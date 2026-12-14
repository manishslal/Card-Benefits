/** Mailgun v3 Messages provider. */
import { EmailMessage, EmailProvider, PasswordResetEmail } from '../types'
import { requiredSetting, safeMessageId, senderAddress, sendRequest } from './provider-utils'

export class MailgunProvider implements EmailProvider {
  async send(message: EmailMessage): Promise<{ messageId: string }> {
    const key = requiredSetting('MAILGUN_API_KEY')
    const domain = requiredSetting('MAILGUN_DOMAIN').toLowerCase()
    if (domain.length > 253 || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain)) {
      throw new Error('Mailgun domain configuration is invalid')
    }
    const region = (process.env.MAILGUN_REGION || 'us').toLowerCase()
    if (region !== 'us' && region !== 'eu') throw new Error('Mailgun region configuration is invalid')
    const host = region === 'eu' ? 'api.eu.mailgun.net' : 'api.mailgun.net'
    const body = new FormData()
    body.set('from', senderAddress())
    body.set('to', message.to)
    body.set('subject', message.subject)
    body.set('text', message.textContent)
    body.set('html', message.htmlContent)
    body.set('o:tracking', 'no')
    body.set('o:tracking-clicks', 'no')
    body.set('o:tracking-opens', 'no')
    const response = await sendRequest(`https://${host}/v3/${domain}/messages`, {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`api:${key}`).toString('base64')}` },
      body,
    })
    let id: unknown
    try { id = ((await response.json()) as { id?: unknown }).id } catch { /* Accepted responses may omit an id. */ }
    return { messageId: safeMessageId(id) }
  }

  async sendPasswordReset(email: PasswordResetEmail): Promise<{ messageId: string }> {
    return this.send(email)
  }
}
