export const ALLOW_PRIVATE_ENV = 'RAVN_ALLOW_PRIVATE_WEBHOOK_URLS'

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.')
  if (parts.length !== 4) return false
  const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN))
  if (octets.some((n) => Number.isNaN(n) || n > 255)) return false
  const [a, b] = octets
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  return a === 192 && b === 168
}

function isPrivateIpv6(host: string): boolean {
  if (host === '::1') return true
  const first = Number.parseInt(host.split(':')[0], 16)
  if (Number.isNaN(first)) return false
  // fe80::/10 link-local and fc00::/7 unique-local.
  return (first >= 0xfe80 && first <= 0xfebf) || (first >= 0xfc00 && first <= 0xfdff)
}

// Literal addresses only. Resolving the hostname here would be racy — the name can point somewhere else by
// the time the worker connects — and would make the schema async, so this stops the obvious cases and is
// not a complete SSRF defence.
export function isPrivateWebhookHost(rawUrl: string): boolean {
  let host: string
  try {
    host = new URL(rawUrl).hostname.toLowerCase()
  } catch {
    return false
  }
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  // The URL API keeps an IPv6 literal in its brackets.
  if (host.startsWith('[') && host.endsWith(']')) return isPrivateIpv6(host.slice(1, -1))
  return isPrivateIpv4(host)
}

export function privateWebhookUrlsAllowed(): boolean {
  return process.env[ALLOW_PRIVATE_ENV] === 'true'
}
