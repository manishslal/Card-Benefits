/** Resend email API provider. Domain-level click/open tracking must remain off
 * for security-sensitive mail such as password reset links. */
import { EmailMessage, EmailProvider, PasswordResetEmail } from '../types'
import { requiredSetting, senderAddress, sendRequest } from './provider-utils'

export class ResendProvider implements EmailProvider {
  async send(message: EmailMessage): Promise<{ messageId: string }> {
    const key = requiredSetting('RESEND_API_KEY')
    const from = senderAddress()
    const response = await sendRequest('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        html: message.htmlContent,
        text: message.textContent,
      }),
    })

    // Treat malformed responses as failures without exposing provider content.
    try {
      const payload: unknown = await response.json()
      if (typeof payload !== 'object' || payload === null || !('id' in payload)) throw new Error()
      const id = payload.id
      if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error()
      return { messageId: id }
    } catch {
      throw new Error('Email delivery failed')
    }
  }

  async sendPasswordReset(email: PasswordResetEmail): Promise<{ messageId: string }> {
    return this.send(email)
  }
}
