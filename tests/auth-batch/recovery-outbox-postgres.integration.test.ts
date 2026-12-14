import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { createHash, randomBytes } from 'node:crypto';
const scratch = process.env.CARDTRACK_SCRATCH_DATABASE_URL;
if (process.env.CARDTRACK_REQUIRE_POSTGRES_TESTS === '1' && !scratch) throw new Error('Scratch database required');
const suite = scratch ? describe : describe.skip;
const m = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('@/shared/lib/email/factory', () => ({ emailProvider: { sendPasswordReset: m.send } }));
suite('recovery outbox on isolated PostgreSQL', () => {
 let db: PrismaClient;
 let outbox: typeof import('../../src/features/auth/lib/recovery-outbox');
 let worker: typeof import('../../src/features/auth/lib/recovery-worker');
 let reset: typeof import('../../src/app/api/auth/reset-password/route').POST;
 let updateProfile: typeof import('../../src/app/api/user/profile/route').POST;
 let adminUpdate: typeof import('../../src/app/api/admin/users/[id]/route').PATCH;
 const email = `outbox-${crypto.randomUUID()}@example.invalid`;
 let userId: string;
 const jobIds: string[] = [];
 const waitForCleanupLock = async () => {
  const deadline = Date.now() + 5_000;
  while (true) {
   const rows = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()`;
   if (Number(rows[0].n) > 0) return;
   if (Date.now() >= deadline) throw new Error('Maintenance did not wait on the locked row');
   await new Promise(resolve => setTimeout(resolve, 25));
  }
 };
 beforeAll(async () => {
  const u = new URL(scratch!); if (u.protocol !== 'postgresql:' || u.hostname !== '127.0.0.1' || u.username !== 'cardtrack_test' || u.pathname !== '/cardtrack_test' || Number(u.port) < 1024) throw new Error('Refusing non-scratch database');
  db = new PrismaClient({ datasources: { db: { url: scratch } } });
  vi.stubEnv('RECOVERY_QUEUE_SECRET', 'synthetic-test-queue-secret-32-bytes-minimum');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://cards.example.invalid');
  vi.doMock('@/shared/lib/prisma', () => ({ default: db, prisma: db }));
  vi.doMock('@/shared/lib', () => ({ prisma: db }));
  vi.doMock('@/features/admin/middleware/auth', () => ({ verifyAdminRole: async () => ({ userId: 'synthetic-admin' }), extractRequestContext: () => ({}), createAuthErrorResponse: () => new Response('', { status: 403 }) }));
  vi.doMock('@/features/admin/lib/audit', () => ({ logResourceUpdate: async () => undefined }));
  outbox = await import('../../src/features/auth/lib/recovery-outbox');
  worker = await import('../../src/features/auth/lib/recovery-worker');
  ({ POST: reset } = await import('../../src/app/api/auth/reset-password/route'));
  ({ POST: updateProfile } = await import('../../src/app/api/user/profile/route'));
  ({ PATCH: adminUpdate } = await import('../../src/app/api/admin/users/[id]/route'));
  userId = (await db.user.create({ data: { email, passwordHash: 'synthetic' } })).id;
 });
 afterAll(async () => { if (db) { for (const id of jobIds) await db.$executeRaw`DELETE FROM "RecoveryOutbox" WHERE id = ${id}`; await db.user.deleteMany({ where: { id: userId } }); await db.$disconnect(); } vi.doUnmock('@/shared/lib/prisma'); vi.doUnmock('@/shared/lib'); vi.doUnmock('@/features/admin/middleware/auth'); vi.doUnmock('@/features/admin/lib/audit'); vi.unstubAllEnvs(); });
 it('requires worker heartbeat before admitting requests', async () => {
  await db.$executeRaw`DELETE FROM "RecoveryWorkerHeartbeat" WHERE id = 'recovery'`;
  expect(await outbox.enqueueRecovery(email)).toBe(false);
  await outbox.heartbeatRecovery();
 });
 it('fences stale leases, preserves encrypted data, and consumes grants on reset', async () => {
  expect(await outbox.enqueueRecovery(email)).toBe(true);
  const first = (await outbox.claimRecovery())!; expect(first).toBeTruthy(); jobIds.push(first.id);
  const decrypted = outbox.decryptJob(first.payload); expect(decrypted.email).toBe(email); expect(first.payload).not.toContain(email); expect(first.payload).not.toContain(decrypted.token);
  await db.$executeRaw`UPDATE "RecoveryOutbox" SET "leaseUntil" = (clock_timestamp() AT TIME ZONE 'UTC') - interval '1 second' WHERE id = ${first.id}`;
  const second = (await outbox.claimRecovery())!; expect(second.id).toBe(first.id); expect(second.leaseId).not.toBe(first.leaseId);
  await outbox.finishRecovery(first.id, first.leaseId);
  await worker.deliverRecoveryJob(decrypted, first); expect(m.send).not.toHaveBeenCalled();
  await worker.deliverRecoveryJob(decrypted, second); expect(m.send).toHaveBeenCalledOnce();
  const response = await reset(new NextRequest('http://localhost/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token: decrypted.token, password: 'NewPass123!' }) }));
  expect(response.status).toBe(200); expect(await db.recoveryGrant.count({ where: { userId } })).toBe(0);
  await outbox.finishRecovery(second.id, second.leaseId);
 });
 it('retains an expired job while its lease and provider send are active', async () => {
  await db.user.update({ where: { id: userId }, data: { recoveryInvalidatedAt: null } });
  await outbox.heartbeatRecovery(); expect(await outbox.enqueueRecovery(email)).toBe(true);
  const job = (await outbox.claimRecovery())!; jobIds.push(job.id);
  let entered!: () => void, release!: () => void;
  const sent = new Promise<void>(resolve => { entered = resolve; });
  const hold = new Promise<void>(resolve => { release = resolve; });
  m.send.mockImplementationOnce(async () => { entered(); await hold; return { messageId: 'synthetic' }; });
  const pending = worker.deliverRecoveryJob(outbox.decryptJob(job.payload), job);
  await sent;
  try {
    await db.$executeRaw`UPDATE "RecoveryOutbox" SET "expiresAt" = (clock_timestamp() AT TIME ZONE 'UTC') - interval '1 second' WHERE id = ${job.id}`;
    await outbox.cleanupExpiredRecoveryData();
    const rows = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM "RecoveryOutbox" WHERE id = ${job.id}`;
    expect(Number(rows[0].n)).toBe(1);
  } finally { release(); await pending; }
  await outbox.finishRecovery(job.id, job.leaseId);
 });
 it('purges expired jobs and grants during maintenance without new requests', async () => {
  const id = `expired-${crypto.randomUUID()}`; const hash = createHash('sha256').update(id).digest('hex');
  await db.$executeRaw`INSERT INTO "RecoveryOutbox" (id, payload, status, "createdAt", "expiresAt") VALUES (${id}, 'synthetic', 'processing', (clock_timestamp() AT TIME ZONE 'UTC') - interval '1 hour', (clock_timestamp() AT TIME ZONE 'UTC') - interval '1 minute')`;
  await db.recoveryGrant.create({ data: { tokenHash: hash, userId, expiresAt: new Date(Date.now() - 60000) } });
  vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('EMAIL_PROVIDER', 'mock');
  await worker.processRecoveryQueue();
  const jobs = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM "RecoveryOutbox" WHERE id = ${id}`;
  expect(Number(jobs[0].n)).toBe(0); expect(await db.recoveryGrant.findUnique({ where: { tokenHash: hash } })).toBeNull();
 });
 it('preserves an active job lease acquired while cleanup is waiting', async () => {
  const id = `lease-race-${crypto.randomUUID()}`; jobIds.push(id);
  let release!: () => void, locked!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const acquired = new Promise<void>(resolve => { locked = resolve; });
  await db.$executeRaw`INSERT INTO "RecoveryOutbox" (id, payload, status, "createdAt", "expiresAt") VALUES (${id}, 'synthetic', 'pending', (clock_timestamp() AT TIME ZONE 'UTC') - interval '1 hour', (clock_timestamp() AT TIME ZONE 'UTC') - interval '1 minute')`;
  const update = db.$transaction(async tx => {
   await tx.$executeRaw`UPDATE "RecoveryOutbox" SET status = 'processing', "leaseUntil" = (clock_timestamp() AT TIME ZONE 'UTC') + interval '2 minutes' WHERE id = ${id}`;
   locked(); await hold;
  }, { timeout: 10_000 });
  await acquired;
  const cleanup = outbox.cleanupExpiredRecoveryData();
  try { await waitForCleanupLock(); } finally { release(); await update; }
  await cleanup;
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT id FROM "RecoveryOutbox" WHERE id = ${id}`;
  expect(rows).toHaveLength(1);
 });
 it('preserves a grant renewed while cleanup is waiting', async () => {
  const tokenHash = createHash('sha256').update(crypto.randomUUID()).digest('hex');
  let release!: () => void, locked!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const acquired = new Promise<void>(resolve => { locked = resolve; });
  await db.recoveryGrant.create({ data: { tokenHash, userId, expiresAt: new Date(Date.now() - 60_000) } });
  try {
   const update = db.$transaction(async tx => {
    await tx.$executeRaw`UPDATE "RecoveryGrant" SET "expiresAt" = (clock_timestamp() AT TIME ZONE 'UTC') + interval '5 minutes' WHERE "tokenHash" = ${tokenHash}`;
    locked(); await hold;
   }, { timeout: 10_000 });
   await acquired;
   const cleanup = outbox.cleanupExpiredRecoveryData();
   try { await waitForCleanupLock(); } finally { release(); await update; }
   await cleanup;
   expect(await db.recoveryGrant.findUnique({ where: { tokenHash } })).not.toBeNull();
  } finally { await db.recoveryGrant.deleteMany({ where: { tokenHash } }); }
 });
 it('purges old recovery rate-limit identifiers without new requests, preserving active limits', async () => {
  const suffix = crypto.randomUUID();
  const expired = `account:expired-${suffix}`;
  const active = `account:active-${suffix}`;
  try {
   await db.$executeRaw`INSERT INTO "RecoveryRateLimit" ("key", "count", "expiresAt") VALUES (${expired}, 1, (clock_timestamp() AT TIME ZONE 'UTC') - interval '2 days'), (${active}, 1, (clock_timestamp() AT TIME ZONE 'UTC') + interval '5 minutes')`;
   await outbox.cleanupExpiredRecoveryData();
   const rows = await db.$queryRaw<{ key: string }[]>`SELECT "key" FROM "RecoveryRateLimit" WHERE "key" IN (${expired}, ${active})`;
   expect(rows.map(row => row.key)).toEqual([active]);
  } finally {
   await db.$executeRaw`DELETE FROM "RecoveryRateLimit" WHERE "key" IN (${expired}, ${active})`;
  }
 });
 it('does not remove a recovery rate limit renewed while maintenance waits for its row lock', async () => {
  const key = `account:renewed-${crypto.randomUUID()}`;
  let release!: () => void, locked!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const acquired = new Promise<void>(resolve => { locked = resolve; });
  await db.$executeRaw`INSERT INTO "RecoveryRateLimit" ("key", "count", "expiresAt") VALUES (${key}, 1, (clock_timestamp() AT TIME ZONE 'UTC') - interval '2 days')`;
  try {
   const update = db.$transaction(async tx => {
    await tx.$executeRaw`UPDATE "RecoveryRateLimit" SET "expiresAt" = (clock_timestamp() AT TIME ZONE 'UTC') + interval '5 minutes' WHERE "key" = ${key}`;
    locked(); await hold;
   }, { timeout: 10_000 });
   await acquired;
   const cleanup = outbox.cleanupExpiredRecoveryData();
   try {
    const deadline = Date.now() + 5_000;
    while (true) {
     const rows = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*)::bigint AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()`;
     if (Number(rows[0].n) > 0) break;
     if (Date.now() >= deadline) throw new Error('Maintenance did not wait on the locked row');
     await new Promise(resolve => setTimeout(resolve, 25));
    }
   } finally { release(); await update; }
   await cleanup;
   const rows = await db.$queryRaw<{ key: string }[]>`SELECT "key" FROM "RecoveryRateLimit" WHERE "key" = ${key}`;
   expect(rows).toHaveLength(1);
  } finally {
   await db.$executeRaw`DELETE FROM "RecoveryRateLimit" WHERE "key" = ${key}`;
  }
 });
 it('enforces capacity and drains a full queue in bounded worker batches', async () => {
  await outbox.heartbeatRecovery();
  const prefix = `capacity-${crypto.randomUUID()}-`;
  const payload = outbox.encryptJob({ email: 'nobody@example.invalid', token: 'b'.repeat(64) });
  await db.$executeRaw`INSERT INTO "RecoveryOutbox" (id, payload, status, "createdAt", "expiresAt") SELECT ${prefix} || n::text, ${payload}, 'pending', (clock_timestamp() AT TIME ZONE 'UTC'), (clock_timestamp() AT TIME ZONE 'UTC') + interval '15 minutes' FROM generate_series(1, 100) n`;
  try {
    expect(await outbox.enqueueRecovery('overflow@example.invalid')).toBe(false);
    vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('EMAIL_PROVIDER', 'mock');
    expect(await worker.processRecoveryQueue()).toEqual({ processed: 100, failed: 0 });
  } finally { await db.$executeRaw`DELETE FROM "RecoveryOutbox" WHERE id LIKE ${prefix + '%'};`; }
 });
 it('consumes all outstanding grants after any successful reset', async () => {
  const first = randomBytes(32).toString('hex'), second = randomBytes(32).toString('hex');
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const expiry = new Date(Date.now() + 60000);
  await db.recoveryGrant.createMany({ data: [{ tokenHash: hash(first), userId, expiresAt: expiry }, { tokenHash: hash(second), userId, expiresAt: expiry }] });
  const req = (token: string) => new NextRequest('http://localhost/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password: 'NewPass123!' }) });
  expect((await reset(req(first))).status).toBe(200); expect((await reset(req(second))).status).toBe(400);
  expect(await db.recoveryGrant.count({ where: { userId } })).toBe(0);
 });
 it('invalidates legacy tokens, grants, and queued requests on profile email change', async () => {
  await outbox.heartbeatRecovery(); expect(await outbox.enqueueRecovery(email)).toBe(true); const queued = (await outbox.claimRecovery())!; jobIds.push(queued.id);
  const token = randomBytes(32).toString('hex'), hash = createHash('sha256').update(token).digest('hex');
  await db.user.update({ where: { id: userId }, data: { passwordResetToken: hash, passwordResetExpiry: new Date(Date.now() + 60000) } });
  await db.recoveryGrant.create({ data: { tokenHash: createHash('sha256').update('grant-' + token).digest('hex'), userId, expiresAt: new Date(Date.now() + 60000) } });
  const response = await updateProfile(new NextRequest('http://localhost/api/user/profile', { method: 'POST', headers: { 'x-user-id': userId }, body: JSON.stringify({ email: `changed-${crypto.randomUUID()}@example.invalid` }) }));
  expect(response.status).toBe(200); const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  expect(user.passwordResetToken).toBeNull(); expect(user.recoveryInvalidatedAt).not.toBeNull(); expect(await db.recoveryGrant.count({ where: { userId } })).toBe(0);
  const resetResponse = await reset(new NextRequest('http://localhost/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password: 'NewPass123!' }) })); expect(resetResponse.status).toBe(400);
  // Restore the synthetic address for following tests without altering the marker.
  await db.user.update({ where: { id: userId }, data: { email } });
  m.send.mockClear(); await worker.deliverRecoveryJob(outbox.decryptJob(queued.payload), queued); expect(m.send).not.toHaveBeenCalled();
  await outbox.finishRecovery(queued.id, queued.leaseId);
 });
 it('invalidates legacy and grant tokens on an active admin email update', async () => {
  const token = randomBytes(32).toString('hex'), digest = createHash('sha256').update(token).digest('hex');
  await db.user.update({ where: { id: userId }, data: { isActive: true, passwordResetToken: digest, passwordResetExpiry: new Date(Date.now() + 60000) } });
  await db.recoveryGrant.create({ data: { tokenHash: createHash('sha256').update('grant-' + token).digest('hex'), userId, expiresAt: new Date(Date.now() + 60000) } });
  const req = new NextRequest('http://localhost/api/admin/users/' + userId, { method: 'PATCH', body: JSON.stringify({ email: `adminchange-${crypto.randomUUID()}@example.invalid`, role: 'USER', isActive: true }) });
  expect((await adminUpdate(req, { params: Promise.resolve({ id: userId }) })).status).toBe(200);
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } }); expect(user.passwordResetToken).toBeNull(); expect(user.recoveryInvalidatedAt).not.toBeNull(); expect(await db.recoveryGrant.count({ where: { userId } })).toBe(0);
  await db.user.update({ where: { id: userId }, data: { email } });
 });
 it('does not issue a queued pre-reset job after an actual password reset', async () => {
  const token = randomBytes(32).toString('hex');
  await db.user.update({ where: { id: userId }, data: { recoveryInvalidatedAt: null, passwordResetToken: createHash('sha256').update(token).digest('hex'), passwordResetExpiry: new Date(Date.now() + 60000) } });
  await outbox.heartbeatRecovery(); expect(await outbox.enqueueRecovery(email)).toBe(true); const queued = (await outbox.claimRecovery())!; jobIds.push(queued.id);
  const req = new NextRequest('http://localhost/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password: 'NewPass123!' }) });
  expect((await reset(req)).status).toBe(200); m.send.mockClear(); await worker.deliverRecoveryJob(outbox.decryptJob(queued.payload), queued); expect(m.send).not.toHaveBeenCalled(); await outbox.finishRecovery(queued.id, queued.leaseId);
 });
 it('invalidates queued requests and grants across deactivation and reactivation', async () => {
  const token = randomBytes(32).toString('hex'), digest = createHash('sha256').update(token).digest('hex');
  await db.user.update({ where: { id: userId }, data: { recoveryInvalidatedAt: null, passwordResetToken: digest, passwordResetExpiry: new Date(Date.now() + 60000), isActive: true } });
  await db.recoveryGrant.create({ data: { tokenHash: createHash('sha256').update('grant-' + token).digest('hex'), userId, expiresAt: new Date(Date.now() + 60000) } });
  await outbox.heartbeatRecovery(); expect(await outbox.enqueueRecovery(email)).toBe(true); const queued = (await outbox.claimRecovery())!; jobIds.push(queued.id);
  const req = new NextRequest('http://localhost/api/admin/users/' + userId, { method: 'PATCH', body: JSON.stringify({ email, role: 'USER', isActive: false }) });
  expect((await adminUpdate(req, { params: Promise.resolve({ id: userId }) })).status).toBe(200);
  let user = await db.user.findUniqueOrThrow({ where: { id: userId } }); expect(user.passwordResetToken).toBeNull(); expect(user.recoveryInvalidatedAt).not.toBeNull(); expect(await db.recoveryGrant.count({ where: { userId } })).toBe(0);
  await db.user.update({ where: { id: userId }, data: { isActive: true } }); m.send.mockClear(); await worker.deliverRecoveryJob(outbox.decryptJob(queued.payload), queued); expect(m.send).not.toHaveBeenCalled(); await outbox.finishRecovery(queued.id, queued.leaseId);
 });
 it('rejects queued jobs that predate security changes even after reactivation', async () => {
  m.send.mockClear(); await outbox.heartbeatRecovery(); expect(await outbox.enqueueRecovery(email)).toBe(true);
  const claim = (await outbox.claimRecovery())!; jobIds.push(claim.id);
  await db.$executeRaw`UPDATE "User" SET "recoveryInvalidatedAt" = (clock_timestamp() AT TIME ZONE 'UTC') + interval '1 second', "isActive" = true WHERE id = ${userId}`;
  await worker.deliverRecoveryJob(outbox.decryptJob(claim.payload), claim); expect(m.send).not.toHaveBeenCalled();
  await outbox.finishRecovery(claim.id, claim.leaseId);
 });
});
