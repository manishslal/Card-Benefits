import { afterEach, describe, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ process: vi.fn() }));
vi.mock('@/features/auth/lib/recovery-worker', () => ({ processRecoveryQueue: m.process }));
import { POST } from '../../src/app/api/cron/process-recovery/route';
const request = (authorization?: string) => new Request('https://example.invalid', { method: 'POST', headers: authorization ? { authorization } : {} });
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
describe('recovery worker endpoint', () => {
 it('fails closed for absent, weak and wrong secrets', async () => {
  vi.stubEnv('CRON_SECRET', ''); expect((await POST(request())).status).toBe(503);
  vi.stubEnv('CRON_SECRET', 'short'); expect((await POST(request())).status).toBe(503);
  vi.stubEnv('CRON_SECRET', 'a'.repeat(40)); expect((await POST(request('Bearer ' + 'b'.repeat(40)))).status).toBe(401); expect(m.process).not.toHaveBeenCalled();
 });
 it('reports failed jobs as unavailable without leaking secret', async () => {
  const secret = 'z'.repeat(40); vi.stubEnv('CRON_SECRET', secret); m.process.mockResolvedValue({ processed: 1, failed: 1 });
  const response = await POST(request(`Bearer ${secret}`)); expect(response.status).toBe(503); expect(JSON.stringify(await response.json())).not.toContain(secret);
 });
});
