import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ find: vi.fn(), transaction: vi.fn(), query: vi.fn(), execute: vi.fn(), send: vi.fn() }));
vi.mock('@/shared/lib/prisma', () => ({ default: { user: { findUnique: m.find }, $transaction: m.transaction } }));
vi.mock('@/shared/lib/email/factory', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib/email/factory')>();
  return { ...actual, emailProvider: { sendPasswordReset: m.send, send: vi.fn() } };
});
import { EmailProviderFactory } from '../../src/shared/lib/email/factory';
import { MockEmailProvider } from '../../src/shared/lib/email/providers/MockEmailProvider';
import { deliverRecoveryJob } from '../../src/features/auth/lib/recovery-worker';
const claim = { id: 'job', leaseId: 'lease' };
const job = { email: 'user@example.invalid', token: 'a'.repeat(64) };
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
beforeEach(() => {
 vi.clearAllMocks(); vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://cards.example.invalid');
 m.find.mockResolvedValue({ id: 'user-1', email: job.email, firstName: 'Test', isActive: true });
 m.query.mockReset().mockResolvedValueOnce([{ id: 'job', createdAt: new Date() }]).mockResolvedValueOnce([{ id: 'user-1' }]).mockResolvedValueOnce([{ userId: 'user-1', expiresAt: new Date(Date.now() + 1800000) }]);
 m.execute.mockResolvedValue(0); m.transaction.mockImplementation(async cb => cb({ $queryRaw: m.query, $executeRaw: m.execute })); m.send.mockResolvedValue({ messageId: 'test' });
});
describe('safe recovery email configuration', () => {
 it.each([undefined, '', 'mock', 'typo'])('rejects missing or mock production provider %s', provider => { vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('EMAIL_PROVIDER', provider); expect(() => EmailProviderFactory.createProvider()).toThrow(); });
 it('allows mock provider locally without logging links', async () => {
  vi.stubEnv('EMAIL_PROVIDER', 'mock'); expect(EmailProviderFactory.createProvider()).toBeInstanceOf(MockEmailProvider);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {}); await new MockEmailProvider().sendPasswordReset({ to: job.email, subject: 'Reset', htmlContent: job.token, textContent: job.token, variables: { resetLink: job.token, expiresAt: 'tomorrow', username: 'Test' } }); expect(JSON.stringify(log.mock.calls)).not.toContain(job.token);
 });
 it('sends correct link and expiry, escaping user-controlled name', async () => {
  m.find.mockResolvedValue({ id: 'user-1', email: job.email, firstName: '<img src=x onerror=alert(1)>', isActive: true });
  await deliverRecoveryJob(job, claim); const email = m.send.mock.calls[0][0];
  const link = new URL(email.variables.resetLink); expect(link.origin).toBe('https://cards.example.invalid'); expect(link.pathname).toBe('/reset-password'); expect(link.searchParams.get('token')).toBe(job.token);
  expect(email.htmlContent).toContain(email.variables.expiresAt); expect(email.textContent).toContain(email.variables.expiresAt); expect(email.htmlContent + email.textContent).not.toMatch(/6 hours/i);
  expect(email.htmlContent).not.toContain('<img src=x onerror=alert(1)>'); expect(email.htmlContent).toContain('&lt;img src=x onerror=alert(1)&gt;');
 });
 it('does not send for unknown, disabled, or stale-lease jobs', async () => {
  m.find.mockResolvedValueOnce(null); await deliverRecoveryJob(job, claim); expect(m.send).not.toHaveBeenCalled();
  m.find.mockResolvedValueOnce({ id: 'user-1', isActive: false }); await deliverRecoveryJob(job, claim); expect(m.send).not.toHaveBeenCalled();
  m.query.mockReset().mockResolvedValueOnce([]); await deliverRecoveryJob(job, claim); expect(m.send).not.toHaveBeenCalled();
 });
});
