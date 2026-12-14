import { describe, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ default: { $transaction: m.transaction } }));
import { encryptJob, decryptJob } from '../../src/features/auth/lib/recovery-outbox';
describe('recovery job encryption', () => {
  it('encrypts address and token using randomized authenticated encryption', () => {
    vi.stubEnv('RECOVERY_QUEUE_SECRET', 'synthetic-queue-secret-only-32-characters');
    const job = { email: 'test@example.invalid', token: 'a'.repeat(64) };
    const encrypted = encryptJob(job);
    expect(encrypted).not.toContain(job.email); expect(encrypted).not.toContain(job.token);
    expect(encryptJob(job)).not.toBe(encrypted); expect(decryptJob(encrypted)).toEqual(job);
    const parts = encrypted.split('.'); parts[1] = Buffer.alloc(16).toString('base64url');
    expect(() => decryptJob(parts.join('.'))).toThrow();
    vi.unstubAllEnvs();
  });
  it('fails closed when the queue secret is absent', () => {
    vi.stubEnv('RECOVERY_QUEUE_SECRET', ''); expect(() => encryptJob({ email: 'a@b.invalid', token: 'a'.repeat(64) })).toThrow(); vi.unstubAllEnvs();
  });
});
