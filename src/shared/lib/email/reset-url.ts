/** Build recovery links from trusted configuration, never from request headers. */
export function buildPasswordResetUrl(token: string): string {
  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL
  if (!configuredUrl && process.env.NODE_ENV === 'production') {
    throw new Error('Public application URL is not configured')
  }

  let base: URL
  try {
    base = new URL(configuredUrl || 'http://localhost:3000')
  } catch {
    throw new Error('Public application URL is invalid')
  }

  if (base.username || base.password || base.search || base.hash || base.pathname !== '/') {
    throw new Error('Public application URL must be an origin')
  }
  if (!['http:', 'https:'].includes(base.protocol)) {
    throw new Error('Public application URL uses an invalid scheme')
  }
  if (process.env.NODE_ENV === 'production') {
    const hostname = base.hostname.toLowerCase()
    if (base.protocol !== 'https:' || hostname === 'localhost' || hostname.endsWith('.localhost') ||
        hostname === '[::1]' || /^127\./.test(hostname) || hostname.endsWith('.local')) {
      throw new Error('Public application URL must use a public HTTPS origin')
    }
  }
  const url = new URL('/reset-password', base)
  url.searchParams.set('token', token)
  return url.toString()
}
