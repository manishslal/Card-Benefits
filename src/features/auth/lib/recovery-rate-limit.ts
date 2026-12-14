import crypto from 'node:crypto';
import prisma from '@/shared/lib/prisma';

/**
 * Durable limits shared by every application replica. Bucket identifiers use
 * an HMAC so a database reader cannot trivially enumerate account emails.
 * Errors propagate: callers must fail closed if the database is unavailable.
 */
function accountKey(email: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('Recovery rate limiting is not configured');
  }
  return `account:${crypto.createHmac('sha256', secret).update(email.trim().toLowerCase()).digest('hex')}`;
}
export async function allowPasswordRecovery(email: string): Promise<string | null> {
  const key = accountKey(email);
  const reservationId = crypto.randomUUID();
  return prisma.$transaction(async tx => {
    // Global cap limits attacks using many distinct email addresses; every
    // request consumes a slot, even when its per-account bucket is blocked.
    const global = await tx.$queryRaw<{ count: number }[]>`
      INSERT INTO "RecoveryRateLimit" ("key", "count", "expiresAt")
      VALUES ('global', 1, (clock_timestamp() AT TIME ZONE 'UTC') + interval '1 minute')
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RecoveryRateLimit"."expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC') THEN 1 ELSE "RecoveryRateLimit"."count" + 1 END,
        "expiresAt" = CASE WHEN "RecoveryRateLimit"."expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC') THEN (clock_timestamp() AT TIME ZONE 'UTC') + interval '1 minute' ELSE "RecoveryRateLimit"."expiresAt" END
      WHERE "RecoveryRateLimit"."expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC') OR "RecoveryRateLimit"."count" < 600
      RETURNING "count"
    `;
    if (!global.length) return null;
    const account = await tx.$queryRaw<{ reservationId: string }[]>`
      INSERT INTO "RecoveryRateLimit" ("key", "count", "expiresAt", "reservationId")
      VALUES (${key}, 1, (clock_timestamp() AT TIME ZONE 'UTC') + interval '5 minutes', ${reservationId})
      ON CONFLICT ("key") DO UPDATE SET "count" = 1, "expiresAt" = (clock_timestamp() AT TIME ZONE 'UTC') + interval '5 minutes', "reservationId" = EXCLUDED."reservationId"
      WHERE "RecoveryRateLimit"."expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC')
      RETURNING "reservationId"
    `;
    return account[0]?.reservationId ?? null;
  });
}

/** Refund only this request's reservation; never remove a newer reservation. */
export async function releasePasswordRecovery(email: string, reservationId: string): Promise<void> {
  const key = accountKey(email);
  await prisma.$executeRaw`DELETE FROM "RecoveryRateLimit" WHERE "key" = ${key} AND "reservationId" = ${reservationId}`;
}
