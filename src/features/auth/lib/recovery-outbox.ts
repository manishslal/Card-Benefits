import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import prisma from '@/shared/lib/prisma';

export const RECOVERY_QUEUE_CAPACITY = 100;
export const RECOVERY_QUEUE_TTL_MINUTES = 15;
export const RECOVERY_HEARTBEAT_MAX_MINUTES = 7;
export interface RecoveryJobPayload { email: string; token: string }

function key(): Buffer {
  const secret = process.env.RECOVERY_QUEUE_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) throw new Error('Recovery queue key unavailable');
  return createHash('sha256').update('cardtrack-recovery-queue-v1\0').update(secret).digest();
}
export function encryptJob(job: RecoveryJobPayload): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(job), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(part => part.toString('base64url')).join('.');
}
export function decryptJob(payload: string): RecoveryJobPayload {
  const parts = payload.split('.');
  if (parts.length !== 3) throw new Error('Invalid recovery job');
  const [iv, tag, data] = parts.map(part => Buffer.from(part, 'base64url'));
  if (iv.length !== 12 || tag.length !== 16 || data.length > 4096) throw new Error('Invalid recovery job');
  const decipher = createDecipheriv('aes-256-gcm', key(), iv); decipher.setAuthTag(tag);
  const job: unknown = JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
  if (!job || typeof job !== 'object' || typeof (job as RecoveryJobPayload).email !== 'string' || !/^[a-f0-9]{64}$/.test((job as RecoveryJobPayload).token)) throw new Error('Invalid recovery job');
  return job as RecoveryJobPayload;
}

/** Capacity and heartbeat checks are serialized across replicas. */
export async function enqueueRecovery(email: string): Promise<boolean> {
  const payload = encryptJob({ email: email.trim().toLowerCase(), token: randomBytes(32).toString('hex') });
  const id = randomUUID();
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(7263411902)`;
    await tx.$executeRaw`DELETE FROM "RecoveryOutbox" WHERE "expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC') AND (status <> 'processing' OR "leaseUntil" IS NULL OR "leaseUntil" <= (clock_timestamp() AT TIME ZONE 'UTC'))`;
    const heartbeat = await tx.$queryRaw<{ ok: boolean }[]>`
      SELECT EXISTS(SELECT 1 FROM "RecoveryWorkerHeartbeat" WHERE id = 'recovery' AND "updatedAt" > (clock_timestamp() AT TIME ZONE 'UTC') - (${RECOVERY_HEARTBEAT_MAX_MINUTES} * interval '1 minute')) AS ok`;
    if (!heartbeat[0]?.ok) return false;
    const count = await tx.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM "RecoveryOutbox"`;
    if (Number(count[0].n) >= RECOVERY_QUEUE_CAPACITY) return false;
    await tx.$executeRaw`
      INSERT INTO "RecoveryOutbox" (id, payload, status, "createdAt", "expiresAt")
      VALUES (${id}, ${payload}, 'pending', (clock_timestamp() AT TIME ZONE 'UTC'), (clock_timestamp() AT TIME ZONE 'UTC') + (${RECOVERY_QUEUE_TTL_MINUTES} * interval '1 minute'))`;
    return true;
  });
}

/** A stale lease is reclaimable. Retries use the same encrypted token. */
export async function claimRecovery(): Promise<{ id: string; payload: string; leaseId: string } | null> {
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<{ id: string; payload: string }[]>`
      SELECT id, payload FROM "RecoveryOutbox" WHERE "expiresAt" > (clock_timestamp() AT TIME ZONE 'UTC')
        AND (status = 'pending' OR (status = 'processing' AND "leaseUntil" < (clock_timestamp() AT TIME ZONE 'UTC')))
      ORDER BY "createdAt" ASC FOR UPDATE SKIP LOCKED LIMIT 1`;
    if (!rows.length) return null;
    const leaseId = randomUUID();
    await tx.$executeRaw`UPDATE "RecoveryOutbox" SET status = 'processing', "leaseId" = ${leaseId}, "leaseUntil" = (clock_timestamp() AT TIME ZONE 'UTC') + interval '2 minutes' WHERE id = ${rows[0].id}`;
    return { ...rows[0], leaseId };
  });
}
export async function finishRecovery(id: string, leaseId: string): Promise<void> {
  await prisma.$executeRaw`DELETE FROM "RecoveryOutbox" WHERE id = ${id} AND status = 'processing' AND "leaseId" = ${leaseId}`;
}
export async function heartbeatRecovery(): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "RecoveryWorkerHeartbeat" (id, "updatedAt") VALUES ('recovery', (clock_timestamp() AT TIME ZONE 'UTC'))
    ON CONFLICT (id) DO UPDATE SET "updatedAt" = EXCLUDED."updatedAt"`;
}

/** Purge a bounded page even when no new recovery requests arrive. */
export async function cleanupExpiredRecoveryData(): Promise<void> {
  await prisma.$executeRaw`DELETE FROM "RecoveryOutbox" WHERE "expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC') AND (status <> 'processing' OR "leaseUntil" IS NULL OR "leaseUntil" <= (clock_timestamp() AT TIME ZONE 'UTC')) AND id IN (SELECT id FROM "RecoveryOutbox" WHERE "expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC') AND (status <> 'processing' OR "leaseUntil" IS NULL OR "leaseUntil" <= (clock_timestamp() AT TIME ZONE 'UTC')) LIMIT 1000)`;
  await prisma.$executeRaw`DELETE FROM "RecoveryGrant" WHERE "expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC') AND "tokenHash" IN (SELECT "tokenHash" FROM "RecoveryGrant" WHERE "expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC') LIMIT 1000)`;
  await prisma.$executeRaw`DELETE FROM "RecoveryRateLimit" WHERE "expiresAt" < (clock_timestamp() AT TIME ZONE 'UTC') - interval '1 day' AND "key" IN (SELECT "key" FROM "RecoveryRateLimit" WHERE "key" LIKE 'account:%' AND "expiresAt" < (clock_timestamp() AT TIME ZONE 'UTC') - interval '1 day' LIMIT 1000)`;
}
