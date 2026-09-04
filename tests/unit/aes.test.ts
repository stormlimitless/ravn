import { expect, test } from 'vitest'
import { decrypt, encrypt } from '@/lib/crypto/aes'

test('round-trips and produces distinct ciphertexts', () => {
  const a = encrypt('secret')
  const b = encrypt('secret')
  expect(a).not.toBe(b)
  expect(decrypt(a)).toBe('secret')
  expect(decrypt(b)).toBe('secret')
})

test('rejects tampered payload', () => {
  const payload = encrypt('secret')
  const bytes = Buffer.from(payload, 'base64')
  bytes[bytes.length - 1] ^= 0xff
  expect(() => decrypt(bytes.toString('base64'))).toThrow()
})
