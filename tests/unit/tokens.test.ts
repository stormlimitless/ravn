import { expect, test } from 'vitest'
import { randomToken, sha256 } from '@/lib/crypto/tokens'

test('randomToken is url safe and 43 chars for 32 bytes', () => {
  const t = randomToken()
  expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/)
})

test('sha256 is deterministic hex', () => {
  expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})
