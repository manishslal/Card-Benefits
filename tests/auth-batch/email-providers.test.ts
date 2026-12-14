import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SendGridProvider } from '@/shared/lib/email/providers/SendGridProvider';
import { MailgunProvider } from '@/shared/lib/email/providers/MailgunProvider';
import type { PasswordResetEmail } from '@/shared/lib/email/types';

const message: PasswordResetEmail = { to: 'recipient@example.invalid', subject: 'Reset', htmlContent: '<p>synthetic-link</p>', textContent: 'synthetic-link', variables: { resetLink: 'synthetic-link', username: 'Name', expiresAt: 'later' } };
const fetchMock = vi.fn();
beforeEach(() => { vi.stubGlobal('fetch', fetchMock); fetchMock.mockReset(); vi.stubEnv('EMAIL_FROM', 'sender@example.invalid'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('SendGrid provider', () => {
  it('sends the text and HTML using the fixed API endpoint with tracking disabled', async () => {
    vi.stubEnv('SENDGRID_API_KEY', 'synthetic-sendgrid-key');
    fetchMock.mockResolvedValue(new Response(null, { status: 202, headers: { 'x-message-id': 'accepted-1' } }));
    expect(await new SendGridProvider().sendPasswordReset(message)).toEqual({ messageId: 'accepted-1' });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.sendgrid.com/v3/mail/send');
    expect(options.headers.Authorization).toBe('Bearer synthetic-sendgrid-key');
    expect(options.redirect).toBe('error');
    const body = JSON.parse(options.body);
    expect(body.from.email).toBe('sender@example.invalid');
    expect(body.personalizations[0].to[0].email).toBe(message.to);
    expect(body.content).toEqual([{ type: 'text/plain', value: message.textContent }, { type: 'text/html', value: message.htmlContent }]);
    expect(body.tracking_settings.click_tracking.enable).toBe(false);
    expect(body.tracking_settings.open_tracking.enable).toBe(false);
  });
  it.each(['SENDGRID_API_KEY', 'EMAIL_FROM'])('refuses missing %s before making a request', async (variable) => {
    vi.stubEnv('SENDGRID_API_KEY', 'synthetic-sendgrid-key'); vi.stubEnv(variable, '');
    await expect(new SendGridProvider().send(message)).rejects.toThrow(); expect(fetchMock).not.toHaveBeenCalled();
  });
  it('does not expose provider error content or credentials', async () => {
    vi.stubEnv('SENDGRID_API_KEY', 'synthetic-sendgrid-key');
    fetchMock.mockResolvedValue(new Response('synthetic-sendgrid-key synthetic-link', { status: 401 }));
    await expect(new SendGridProvider().send(message)).rejects.toThrow(/^Email delivery failed$/);
  });
  it('sanitizes network errors', async () => {
    vi.stubEnv('SENDGRID_API_KEY', 'synthetic-sendgrid-key');
    fetchMock.mockRejectedValue(new Error('synthetic-sendgrid-key synthetic-link'));
    await expect(new SendGridProvider().send(message)).rejects.toThrow(/^Email delivery failed$/);
  });
});

describe('Mailgun provider', () => {
  it('uses region-specific fixed host, multipart fields, basic auth, and no tracking', async () => {
    vi.stubEnv('MAILGUN_API_KEY', 'synthetic-mailgun-key'); vi.stubEnv('MAILGUN_DOMAIN', 'mail.example.invalid'); vi.stubEnv('MAILGUN_REGION', 'eu');
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: 'mailgun-1' }), { status: 200, headers: { 'content-type': 'application/json' } }));
    expect(await new MailgunProvider().sendPasswordReset(message)).toEqual({ messageId: 'mailgun-1' });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.eu.mailgun.net/v3/mail.example.invalid/messages');
    expect(options.headers.Authorization).toBe(`Basic ${Buffer.from('api:synthetic-mailgun-key').toString('base64')}`);
    expect(options.redirect).toBe('error');
    expect(options.body.get('from')).toBe('sender@example.invalid'); expect(options.body.get('to')).toBe(message.to);
    expect(options.body.get('text')).toBe(message.textContent); expect(options.body.get('html')).toBe(message.htmlContent);
    expect(options.body.get('o:tracking')).toBe('no');
  });
  it.each(['MAILGUN_API_KEY', 'MAILGUN_DOMAIN', 'EMAIL_FROM'])('refuses missing %s before making a request', async (variable) => {
    vi.stubEnv('MAILGUN_API_KEY', 'synthetic-mailgun-key'); vi.stubEnv('MAILGUN_DOMAIN', 'mail.example.invalid'); vi.stubEnv(variable, '');
    await expect(new MailgunProvider().send(message)).rejects.toThrow(); expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each(['evil.example/path', 'https://evil.example', '../evil', 'evil@example.com'])('rejects invalid domain %s', async (domain) => {
    vi.stubEnv('MAILGUN_API_KEY', 'synthetic-mailgun-key'); vi.stubEnv('MAILGUN_DOMAIN', domain);
    await expect(new MailgunProvider().send(message)).rejects.toThrow(); expect(fetchMock).not.toHaveBeenCalled();
  });
  it('does not expose provider error content or credentials', async () => {
    vi.stubEnv('MAILGUN_API_KEY', 'synthetic-mailgun-key'); vi.stubEnv('MAILGUN_DOMAIN', 'mail.example.invalid');
    fetchMock.mockResolvedValue(new Response('synthetic-mailgun-key synthetic-link', { status: 401 }));
    await expect(new MailgunProvider().send(message)).rejects.toThrow(/^Email delivery failed$/);
  });
  it('rejects unsupported region without sending credentials', async () => {
    vi.stubEnv('MAILGUN_API_KEY', 'synthetic-mailgun-key'); vi.stubEnv('MAILGUN_DOMAIN', 'mail.example.invalid'); vi.stubEnv('MAILGUN_REGION', 'https://attacker.invalid');
    await expect(new MailgunProvider().send(message)).rejects.toThrow(); expect(fetchMock).not.toHaveBeenCalled();
  });
  it('sanitizes network errors', async () => {
    vi.stubEnv('MAILGUN_API_KEY', 'synthetic-mailgun-key'); vi.stubEnv('MAILGUN_DOMAIN', 'mail.example.invalid');
    fetchMock.mockRejectedValue(new Error('synthetic-mailgun-key synthetic-link'));
    await expect(new MailgunProvider().send(message)).rejects.toThrow(/^Email delivery failed$/);
  });
});
