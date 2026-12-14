import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ cleanup: vi.fn(), claim: vi.fn(), decrypt: vi.fn(), finish: vi.fn(), heartbeat: vi.fn() }));
vi.mock('@/features/auth/lib/recovery-outbox', () => ({ cleanupExpiredRecoveryData: m.cleanup, claimRecovery: m.claim, decryptJob: m.decrypt, finishRecovery: m.finish, heartbeatRecovery: m.heartbeat }));
vi.mock('@/shared/lib/prisma', () => ({ default: {} }));
vi.mock('@/shared/lib/email/factory', () => ({ emailProvider: { sendPasswordReset: vi.fn() } }));
import { processRecoveryQueue } from '../../src/features/auth/lib/recovery-worker';
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('EMAIL_PROVIDER', 'mock'); vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://cards.example.invalid'); vi.stubEnv('RECOVERY_QUEUE_SECRET', 'a'.repeat(40)); m.claim.mockResolvedValue(null); });
afterEach(() => vi.unstubAllEnvs());
describe('recovery worker health', () => {
 it('publishes heartbeat after a fully successful empty run', async () => { expect(await processRecoveryQueue()).toEqual({ processed: 0, failed: 0 }); expect(m.heartbeat).toHaveBeenCalledOnce(); });
 it('does not mark itself healthy if a job fails', async () => {
  m.claim.mockResolvedValueOnce({ id: 'job', leaseId: 'lease', payload: 'invalid' }); m.decrypt.mockImplementation(() => { throw new Error('bad'); });
  expect(await processRecoveryQueue()).toEqual({ processed: 0, failed: 1 }); expect(m.heartbeat).not.toHaveBeenCalled(); expect(m.finish).not.toHaveBeenCalled();
 });
 it('does not mark itself healthy when static configuration is missing', async () => { vi.stubEnv('RECOVERY_QUEUE_SECRET', ''); await expect(processRecoveryQueue()).rejects.toThrow(); expect(m.heartbeat).not.toHaveBeenCalled(); });
});
