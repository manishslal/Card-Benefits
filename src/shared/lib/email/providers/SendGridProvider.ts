/** SendGrid v3 Mail Send provider. */
import { EmailMessage, EmailProvider, PasswordResetEmail } from '../types'
import { requiredSetting, safeMessageId, senderAddress, sendRequest } from './provider-utils'

export class SendGridProvider implements EmailProvider {
  async send(message: EmailMessage): Promise<{ messageId: string }> {
    const key = requiredSetting('SENDGRID_API_KEY')
    const from = senderAddress()
    const response = await sendRequest('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: message.to }] }],
        from: { email: from },
        subject: message.subject,
        content: [{ type: 'text/plain', value: message.textContent }, { type: 'text/html', value: message.htmlContent }],
        tracking_settings: { click_tracking: { enable: false, enable_text: false }, open_tracking: { enable: false } },
      }),
    })
    return { messageId: safeMessageId(response.headers.get('x-message-id')) }
  }

  async sendPasswordReset(email: PasswordResetEmail): Promise<{ messageId: string }> {
    return this.send(email)
  }
}
