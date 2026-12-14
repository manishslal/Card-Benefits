/**
 * Email provider factory.
 * 
 * Creates appropriate email provider instance based on environment configuration.
 * Supports: mock, sendgrid, mailgun, resend.
 */

import { EmailProvider } from './types'
import { MockEmailProvider } from './providers/MockEmailProvider'
import { SendGridProvider } from './providers/SendGridProvider'
import { MailgunProvider } from './providers/MailgunProvider'
import { ResendProvider } from './providers/ResendProvider'

export class EmailProviderFactory {
  /**
   * Create email provider based on EMAIL_PROVIDER environment variable.
   * The mock is restricted to non-production environments.
   */
  static createProvider(): EmailProvider {
    const provider = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase()

    if ((!provider || provider === 'mock') && process.env.NODE_ENV !== 'production') {
      return new MockEmailProvider()
    }

    switch (provider) {
      case 'sendgrid':
        return new SendGridProvider()
      case 'mailgun':
        return new MailgunProvider()
      case 'resend':
        return new ResendProvider()
      default:
        throw new Error('A supported production email provider must be configured')
    }
  }
}

/**
 * Resolve configuration when sending rather than at build/import time.
 */
export const emailProvider: EmailProvider = {
  send: (message) => EmailProviderFactory.createProvider().send(message),
  sendPasswordReset: (email) => EmailProviderFactory.createProvider().sendPasswordReset(email),
}
