import { randomUUID } from 'node:crypto'

/** Provider errors must never include secrets or message contents. */
export function requiredSetting(name: string): string {
  const value = process.env[name]?.trim()
  if (!value || /[\r\n]/.test(value)) throw new Error(`Email configuration missing or invalid: ${name}`)
  return value
}

export function senderAddress(): string {
  const from = requiredSetting('EMAIL_FROM')
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(from)) throw new Error('Email sender configuration is invalid')
  return from
}

export function safeMessageId(value: unknown): string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 && !/[\r\n]/.test(value)
    ? value
    : randomUUID()
}

export async function sendRequest(url: string, options: RequestInit): Promise<Response> {
  try {
    const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(10_000) })
    if (!response.ok) throw new Error('Unsuccessful response')
    return response
  } catch {
    throw new Error('Email delivery failed')
  }
}
