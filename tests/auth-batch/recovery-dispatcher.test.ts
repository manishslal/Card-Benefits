import { describe, expect, it, vi } from 'vitest';
import { dispatchRecovery } from '../../scripts/recovery-dispatcher.mjs';
const env = { CRON_SECRET: 's'.repeat(40), RECOVERY_WORKER_URL: 'https://app.example.invalid/api/cron/process-recovery' };
describe('recovery dispatcher', () => {
 it('uses the trusted HTTPS endpoint without following redirects', async () => {
  const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, failed: 0, processed: 3 }) });
  expect(await dispatchRecovery(env, fetcher)).toEqual({ processed: 3 });
  expect(fetcher.mock.calls[0][1]).toMatchObject({ method: 'POST', redirect: 'error' });
  expect(fetcher.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
 });
 it.each(['', 'short'])('rejects missing/weak secrets', async secret => { await expect(dispatchRecovery({ ...env, CRON_SECRET: secret }, vi.fn())).rejects.toThrow(); });
 it.each(['http://app.example.invalid/api/cron/process-recovery', 'https://evil.invalid/redirect', 'https://user:pass@host.invalid/api/cron/process-recovery'])('rejects invalid endpoint', async url => { await expect(dispatchRecovery({ ...env, RECOVERY_WORKER_URL: url }, vi.fn())).rejects.toThrow(); });
 it('fails on rejected network, non-success HTTP and failed worker results', async () => {
  await expect(dispatchRecovery(env, vi.fn().mockRejectedValue(new Error('network')))).rejects.toThrow();
  await expect(dispatchRecovery(env, vi.fn().mockResolvedValue({ ok: false }))).rejects.toThrow();
  await expect(dispatchRecovery(env, vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: false, failed: 1 }) }))).rejects.toThrow();
 });
});
