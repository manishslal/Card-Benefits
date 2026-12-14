import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';

// This suite only accepts the explicitly provisioned, disposable local cluster.
// Never fall back to DATABASE_URL: test setup can load production-like env files.
const scratchUrl = process.env.CARDTRACK_SCRATCH_DATABASE_URL;
if (process.env.CARDTRACK_REQUIRE_POSTGRES_TESTS === '1' && !scratchUrl) {
  throw new Error('CARDTRACK_SCRATCH_DATABASE_URL is required when PostgreSQL integration tests are mandatory');
}
const suite = scratchUrl ? describe : describe.skip;

suite('PostgreSQL password reset and session locking', () => {
  let db: PrismaClient;
  let createSession: typeof import('../../src/features/auth/lib/session').createSessionForVerifiedPassword;
  let reset: typeof import('../../src/app/api/auth/reset-password/route').POST;
  let deactivate: typeof import('../../src/app/api/admin/users/[id]/route').PATCH;
  let userId: string;
  let resetToken: string;
  let sessionToken: string;
  let pause: { model: string; action: string; entered: () => void; resume: Promise<void> } | undefined;
  let failRevocation = false;
  const oldHash = 'scratch-old-hash';
  const expiresAt = () => new Date(Date.now() + 120_000);
  const deferred = () => {
    let resolve!: () => void;
    const promise = new Promise<void>(r => { resolve = r; });
    return { promise, resolve };
  };
  const request = () => new NextRequest('http://localhost/api/auth/reset-password', {
    method: 'POST', body: JSON.stringify({ token: resetToken, password: 'NewPass123!' }),
  });
  const login = () => createSession(userId, oldHash, sessionToken, expiresAt());
  const setPause = (model: string, action: string) => {
    const entered = deferred();
    const release = deferred();
    pause = { model, action, entered: entered.resolve, resume: release.promise };
    return { entered: entered.promise, release: release.resolve };
  };
  const waitForBlockedTransaction = async () => {
    const until = Date.now() + 10_000;
    while (Date.now() < until) {
      const rows = await db.$queryRaw<{ count: bigint }[]>`
        SELECT count(*)::bigint AS count FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()
      `;
      if (Number(rows[0].count) > 0) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error('Expected a concurrent transaction to wait on a PostgreSQL lock');
  };

  beforeAll(async () => {
    const url = new URL(scratchUrl!);
    const port = Number(url.port);
    if (url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' || !Number.isInteger(port) || port < 1024 || port > 65535 || url.pathname !== '/cardtrack_test' || url.username !== 'cardtrack_test') {
      throw new Error('Refusing to run destructive integration fixtures outside the designated scratch PostgreSQL instance');
    }
    db = new PrismaClient({ datasources: { db: { url: scratchUrl } } });
    db.$use(async (params, next) => {
      if (failRevocation && params.model === 'Session' && params.action === 'updateMany') throw new Error('synthetic audit: revoke failure');
      if (pause && params.model === pause.model && params.action === pause.action) {
        const barrier = pause;
        pause = undefined;
        barrier.entered();
        await barrier.resume;
      }
      return next(params);
    });
    vi.doMock('@/shared/lib', () => ({ prisma: db }));
    vi.doMock('@/shared/lib/prisma', () => ({ default: db, prisma: db }));
    vi.doMock('@/features/admin/middleware/auth', () => ({ verifyAdminRole: async () => ({ userId: 'synthetic-admin' }), extractRequestContext: () => ({}), createAuthErrorResponse: () => new Response('', { status: 403 }) }));
    vi.doMock('@/features/admin/lib/audit', () => ({ logResourceUpdate: async () => undefined }));
    ({ createSessionForVerifiedPassword: createSession } = await import('../../src/features/auth/lib/session'));
    ({ POST: reset } = await import('../../src/app/api/auth/reset-password/route'));
    ({ PATCH: deactivate } = await import('../../src/app/api/admin/users/[id]/route'));
  });
  beforeEach(async () => {
    pause = undefined;
    failRevocation = false;
    resetToken = createHash('sha256').update(crypto.randomUUID()).digest('hex');
    sessionToken = `scratch-session-${crypto.randomUUID()}`;
    const user = await db.user.create({ data: { email: `scratch-${crypto.randomUUID()}@example.invalid`, passwordHash: oldHash, passwordResetToken: createHash('sha256').update(resetToken).digest('hex'), passwordResetExpiry: expiresAt() } });
    userId = user.id;
  });
  afterEach(async () => {
    pause = undefined;
    failRevocation = false;
    if (userId) await db.user.deleteMany({ where: { id: userId } });
  });
  afterAll(async () => {
    if (db) {
      await db.$disconnect();
    }
    vi.doUnmock('@/shared/lib');
    vi.doUnmock('@/shared/lib/prisma');
    vi.doUnmock('@/features/admin/middleware/auth');
    vi.doUnmock('@/features/admin/lib/audit');
  });

  it('revokes a session that wins the row lock before reset', async () => {
    const gate = setPause('Session', 'create');
    const loginPromise = login();
    await gate.entered;
    const resetPromise = reset(request());
    try { await waitForBlockedTransaction(); } finally { gate.release(); }
    expect(await loginPromise).not.toBeNull();
    expect((await resetPromise).status).toBe(200);
    expect((await db.session.findUniqueOrThrow({ where: { sessionToken } })).isValid).toBe(false);
    const updated = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(Math.abs(updated.updatedAt.getTime() - Date.now())).toBeLessThan(10_000);
  });
  it('rejects stale credentials when reset wins the row lock', async () => {
    const gate = setPause('Session', 'updateMany');
    const resetPromise = reset(request());
    await gate.entered;
    const loginPromise = login();
    try { await waitForBlockedTransaction(); } finally { gate.release(); }
    expect((await resetPromise).status).toBe(200);
    expect(await loginPromise).toBeNull();
    expect(await db.session.count({ where: { userId } })).toBe(0);
  });
  const deactivateUser = async () => {
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    const req = new NextRequest('http://localhost/api/admin/users/' + userId, {
      method: 'PATCH', body: JSON.stringify({ email: user.email, role: 'USER', isActive: false }),
    });
    return deactivate(req, { params: Promise.resolve({ id: userId }) });
  };
  it('revokes a session that wins the lock before account deactivation', async () => {
    const gate = setPause('Session', 'create');
    const loginPromise = login();
    await gate.entered;
    const deactivatePromise = deactivateUser();
    try { await waitForBlockedTransaction(); } finally { gate.release(); }
    expect(await loginPromise).not.toBeNull();
    expect((await deactivatePromise).status).toBe(200);
    expect((await db.session.findUniqueOrThrow({ where: { sessionToken } })).isValid).toBe(false);
  });
  it('rejects session creation when deactivation wins the lock', async () => {
    const gate = setPause('Session', 'updateMany');
    const deactivatePromise = deactivateUser();
    await gate.entered;
    const loginPromise = login();
    try { await waitForBlockedTransaction(); } finally { gate.release(); }
    expect((await deactivatePromise).status).toBe(200);
    expect(await loginPromise).toBeNull();
    expect(await db.session.count({ where: { userId } })).toBe(0);
  });
  it('rolls back deactivation if session revocation fails', async () => {
    expect(await login()).not.toBeNull();
    failRevocation = true;
    expect((await deactivateUser()).status).toBe(500);
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.isActive).toBe(true);
    expect((await db.session.findUniqueOrThrow({ where: { sessionToken } })).isValid).toBe(true);
  });
  it('invalidates outstanding reset tokens when deactivation wins the row lock', async () => {
    const gate = setPause('Session', 'updateMany');
    const deactivatePromise = deactivateUser();
    await gate.entered;
    const resetPromise = reset(request());
    try { await waitForBlockedTransaction(); } finally { gate.release(); }
    expect((await deactivatePromise).status).toBe(200);
    expect((await resetPromise).status).toBe(400);
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.passwordHash).toBe(oldHash);
    expect(user.passwordResetToken).toBeNull();
    expect(user.passwordResetExpiry).toBeNull();
  });
  it('clears reset tokens if a reset wins before deactivation', async () => {
    const gate = setPause('Session', 'updateMany');
    const resetPromise = reset(request());
    await gate.entered;
    const deactivatePromise = deactivateUser();
    try { await waitForBlockedTransaction(); } finally { gate.release(); }
    expect((await resetPromise).status).toBe(200);
    expect((await deactivatePromise).status).toBe(200);
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.isActive).toBe(false);
    expect(user.passwordResetToken).toBeNull();
  });
  it('does not consume a reset token for an already disabled account', async () => {
    await db.user.update({ where: { id: userId }, data: { isActive: false } });
    expect((await reset(request())).status).toBe(400);
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).passwordHash).toBe(oldHash);
  });
  it('allows exactly one concurrent use of a reset token', async () => {
    const results = await Promise.all([reset(request()), reset(request())]);
    expect(results.map(r => r.status).sort()).toEqual([200, 400]);
  });
  it('rejects a token that expires while its reset is waiting for the user row lock', async () => {
    const expiration = new Date(Date.now() + 1500);
    await db.user.update({ where: { id: userId }, data: { passwordResetExpiry: expiration } });
    const locked = deferred();
    const unlock = deferred();
    const locker = db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      locked.resolve();
      await unlock.promise;
    }, { timeout: 10_000 });
    await locked.promise;
    const resetPromise = reset(request());
    try {
      await waitForBlockedTransaction();
      // Use the database clock, not the process clock, to know when the token
      // has actually expired while the reset waits behind the held row lock.
      while (true) {
        const rows = await db.$queryRaw<{ expired: boolean }[]>`SELECT clock_timestamp() >= ${expiration} AS expired`;
        if (rows[0].expired) break;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
    } finally {
      unlock.resolve();
      await locker;
    }
    expect((await resetPromise).status).toBe(400);
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.passwordHash).toBe(oldHash);
  });
  it('rolls back the password and token if session revocation fails', async () => {
    failRevocation = true;
    expect((await reset(request())).status).toBe(500);
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.passwordHash).toBe(oldHash);
    expect(user.passwordResetToken).toBe(createHash('sha256').update(resetToken).digest('hex'));
  });
});
