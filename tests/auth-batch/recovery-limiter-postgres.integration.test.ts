import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { createHmac, randomUUID } from 'node:crypto';

const scratchUrl = process.env.CARDTRACK_SCRATCH_DATABASE_URL;
if (process.env.CARDTRACK_REQUIRE_POSTGRES_TESTS === '1' && !scratchUrl) throw new Error('Scratch database is required');
const suite = scratchUrl ? describe : describe.skip;

suite('durable recovery throttling on PostgreSQL', () => {
  let db: PrismaClient;
  let allow: typeof import('../../src/features/auth/lib/recovery-rate-limit').allowPasswordRecovery;
  let release: typeof import('../../src/features/auth/lib/recovery-rate-limit').releasePasswordRecovery;
  const secret = 'synthetic-test-secret-32-bytes-minimum';
  const email = `rate-${randomUUID()}@example.invalid`;
  const key = `account:${createHmac('sha256', secret).update(email).digest('hex')}`;

  beforeAll(async () => {
    const url = new URL(scratchUrl!);
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/cardtrack_test' || url.username !== 'cardtrack_test' || !url.port || Number(url.port) < 1024) throw new Error('Refusing to run outside dedicated local scratch database');
    db = new PrismaClient({ datasources: { db: { url: scratchUrl } } });
    vi.stubEnv('SESSION_SECRET', secret);
    vi.doMock('@/shared/lib/prisma', () => ({ default: db }));
    ({ allowPasswordRecovery: allow, releasePasswordRecovery: release } = await import('../../src/features/auth/lib/recovery-rate-limit'));
  });
  afterAll(async () => {
    if (db) {
      await db.$executeRaw`DELETE FROM "RecoveryRateLimit" WHERE "key" = ${key}`;
      await db.$disconnect();
    }
    vi.doUnmock('@/shared/lib/prisma');
    vi.unstubAllEnvs();
  });
  it('permits only one concurrent request for the same normalized email and allows the next window', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => allow(i % 2 ? email.toUpperCase() : ` ${email} `)));
    expect(results.filter(Boolean)).toHaveLength(1);
    await db.$executeRaw`UPDATE "RecoveryRateLimit" SET "expiresAt" = (clock_timestamp() AT TIME ZONE 'UTC') - interval '1 second' WHERE "key" = ${key}`;
    expect(await allow(email)).toEqual(expect.any(String));
  });
  it('refunds a failed request without deleting a later reservation', async () => {
    await db.$executeRaw`DELETE FROM "RecoveryRateLimit" WHERE "key" = ${key}`;
    const first = (await allow(email))!;
    await release(email, first);
    const second = (await allow(email))!;
    expect(second).not.toBe(first);
    await release(email, first);
    expect(await allow(email)).toBeNull();
    await release(email, second);
    expect(await allow(email)).toEqual(expect.any(String));
  });
});
