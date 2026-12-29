import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto'
import { encryptionKey } from './aes'

// Public links (confirm a signup, stay subscribed) carry their ids signed rather than stored. Each
// purpose derives its own key, so a token minted for one link is useless for another.

function mac(purpose: string, payload: string): string {
  const key = Buffer.from(hkdfSync('sha256', encryptionKey(), '', `ravn-${purpose}`, 32))
  return createHmac('sha256', key).update(payload).digest('hex')
}

export function signToken(purpose: string, ids: string[]): string {
  const payload = ids.join('.')
  return Buffer.from(`${payload}.${mac(purpose, payload)}`, 'utf8').toString('base64url')
}

export function verifyToken(purpose: string, token: string, count: number): string[] | null {
  if (!token || !/^[A-Za-z0-9_-]+$/.test(token)) return null
  const parts = Buffer.from(token, 'base64url').toString('utf8').split('.')
  if (parts.length !== count + 1) return null
  const ids = parts.slice(0, count)
  if (ids.some((id) => !id)) return null
  const expected = Buffer.from(mac(purpose, ids.join('.')), 'utf8')
  const actual = Buffer.from(parts[count], 'utf8')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
  return ids
}

export function publicUrl(path: string): string {
  return `${(process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, '')}${path}`
}
