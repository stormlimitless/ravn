export const ALLOW_PRIVATE_ENV = 'RAVN_ALLOW_PRIVATE_WEBHOOK_URLS'

function ipv4Octets(host: string): number[] | null {
  const parts = host.split('.')
  if (parts.length !== 4) return null
  const octets = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN))
  return octets.some((n) => Number.isNaN(n) || n > 255) ? null : octets
}

function isPrivateOctets([a, b]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  return a === 192 && b === 168
}

function isPrivateIpv4(host: string): boolean {
  const octets = ipv4Octets(host)
  return octets !== null && isPrivateOctets(octets)
}

// Expanded to all eight groups so the compressed and IPv4-embedded spellings of an address cannot each
// need their own special case. Returns null for anything that is not a well-formed literal.
function expandIpv6(literal: string): number[] | null {
  const zone = literal.indexOf('%')
  let host = zone === -1 ? literal : literal.slice(0, zone)
  const lastColon = host.lastIndexOf(':')
  if (lastColon === -1) return null
  const tail = host.slice(lastColon + 1)
  if (tail.includes('.')) {
    const octets = ipv4Octets(tail)
    if (!octets) return null
    const hi = ((octets[0] << 8) | octets[1]).toString(16)
    const lo = ((octets[2] << 8) | octets[3]).toString(16)
    host = `${host.slice(0, lastColon + 1)}${hi}:${lo}`
  }
  const halves = host.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const missing = 8 - head.length - rest.length
  if (halves.length === 2 && missing < 0) return null
  const groups = halves.length === 2 ? [...head, ...Array<string>(missing).fill('0'), ...rest] : head
  if (groups.length !== 8) return null
  const nums = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? Number.parseInt(g, 16) : NaN))
  return nums.some(Number.isNaN) ? null : nums
}

function isPrivateIpv6(literal: string): boolean {
  const groups = expandIpv6(literal)
  if (!groups) return false
  // ::, ::1, ::a.b.c.d and ::ffff:a.b.c.d all carry an IPv4 address in the low 32 bits, and the mapped form
  // is the one that reaches a loopback or metadata address while looking like an IPv6 literal.
  const low = groups.slice(0, 5).every((n) => n === 0) && (groups[5] === 0 || groups[5] === 0xffff)
  if (low) return isPrivateOctets([groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff])
  // fe80::/10 link-local and fc00::/7 unique-local.
  return (groups[0] >= 0xfe80 && groups[0] <= 0xfebf) || (groups[0] >= 0xfc00 && groups[0] <= 0xfdff)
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
  // A trailing dot names the same host to every resolver, so it must not be a way past the checks below.
  if (host.endsWith('.') && host !== '.') host = host.slice(0, -1)
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  // The URL API keeps an IPv6 literal in its brackets.
  if (host.startsWith('[') && host.endsWith(']')) return isPrivateIpv6(host.slice(1, -1))
  return isPrivateIpv4(host)
}

export function privateWebhookUrlsAllowed(): boolean {
  return process.env[ALLOW_PRIVATE_ENV] === 'true'
}
