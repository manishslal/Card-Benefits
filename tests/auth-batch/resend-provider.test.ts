import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EmailProviderFactory } from '../../src/shared/lib/email/factory'
import { ResendProvider } from '../../src/shared/lib/email/providers/ResendProvider'

const message = {
  to: 'user@example.invalid', subject: 'Reset password', htmlContent: '<a href="https://example.invalid/reset?token=secret">Reset</a>', textContent: 'Reset link',
}

describe('Resend email provider', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('EMAIL_PROVIDER', 'resend')
    vi.stubEnv('RESEND_API_KEY', 'synthetic-key')
    vi.stubEnv('EMAIL_FROM', 'security@example.invalid')
  })
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('selects Resend and sends text and HTML through its fixed HTTPS endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: '12345678-1234-4234-8234-123456789abc' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    expect(EmailProviderFactory.createProvider()).toBeInstanceOf(ResendProvider)
    const result = await EmailProviderFactory.createProvider().send(message)
    expect(result.messageId).toBe('12345678-1234-4234-8234-123456789abc')
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.resend.com/emails')
    expect(options.method).toBe('POST')
    expect(options.redirect).toBe('error')
    expect(options.signal).toBeInstanceOf(AbortSignal)
    expect(options.headers.Authorization).toBe('Bearer synthetic-key')
    expect(JSON.parse(options.body)).toEqual({ from: 'security@example.invalid', to: ['user@example.invalid'], subject: 'Reset password', html: message.htmlContent, text: message.textContent })
  })

  it('refuses missing or malformed configuration before making a request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('RESEND_API_KEY', '')
    await expect(new ResendProvider().send(message)).rejects.toThrow('Email configuration')
    vi.stubEnv('RESEND_API_KEY', 'synthetic-key')
    vi.stubEnv('EMAIL_FROM', 'bad\r\nheader@example.invalid')
    await expect(new ResendProvider().send(message)).rejects.toThrow()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sanitizes provider and network errors without leaking body, token, or key', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('synthetic-key secret')))
    await expect(new ResendProvider().send(message)).rejects.toThrow(/^Email delivery failed$/)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('synthetic-key secret', { status: 401 })))
    await expect(new ResendProvider().send(message)).rejects.toThrow(/^Email delivery failed$/)
  })

  it('rejects malformed success responses without exposing their contents', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"id":"synthetic-key secret"}', { status: 200 })))
    await expect(new ResendProvider().send(message)).rejects.toThrow(/^Email delivery failed$/)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('invalid-json', { status: 200 })))
    await expect(new ResendProvider().send(message)).rejects.toThrow(/^Email delivery failed$/)
  })

  it('sends password resets through the same safe transport', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: '12345678-1234-4234-8234-123456789abc' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await new ResendProvider().sendPasswordReset({ ...message, variables: { resetLink: 'https://example.invalid/reset?token=secret', expiresAt: 'tomorrow', username: 'User' } })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
