import { expect, test } from 'vitest'
import { signPayload, verifySignature, SIGNATURE_TOLERANCE_SECONDS } from '@/lib/webhooks/signature'

const secret = 'whsec_abc123'
const body = JSON.stringify({ id: 'del_1', type: 'message.bounce' })

test('a signature it produced verifies', () => {
  const header = signPayload(secret, body, 1_700_000_000)
  expect(header).toMatch(/^t=1700000000,v1=[0-9a-f]{64}$/)
  expect(verifySignature(secret, body, header, 1_700_000_000)).toBe(true)
})

test('the timestamp is inside the signed string, so moving it invalidates the signature', () => {
  const header = signPayload(secret, body, 1_700_000_000)
  const moved = header.replace('t=1700000000', 't=1700000001')
  expect(verifySignature(secret, body, moved, 1_700_000_001)).toBe(false)
})

test('a tampered body fails', () => {
  const header = signPayload(secret, body, 1_700_000_000)
  expect(verifySignature(secret, `${body} `, header, 1_700_000_000)).toBe(false)
})

test('the wrong secret fails', () => {
  const header = signPayload(secret, body, 1_700_000_000)
  expect(verifySignature('whsec_other', body, header, 1_700_000_000)).toBe(false)
})

test('an old timestamp is refused', () => {
  const header = signPayload(secret, body, 1_700_000_000)
  expect(verifySignature(secret, body, header, 1_700_000_000 + SIGNATURE_TOLERANCE_SECONDS + 1)).toBe(false)
  expect(verifySignature(secret, body, header, 1_700_000_000 + SIGNATURE_TOLERANCE_SECONDS - 1)).toBe(true)
})

// A one-sided freshness check would accept a pre-dated signature banked for later replay, and every
// other case in this file ages the signature, so only this one would catch that regression.
test('a timestamp too far in the future is refused', () => {
  const now = 1_700_000_000
  expect(verifySignature(secret, body, signPayload(secret, body, now + SIGNATURE_TOLERANCE_SECONDS + 1), now)).toBe(false)
  expect(verifySignature(secret, body, signPayload(secret, body, now + SIGNATURE_TOLERANCE_SECONDS - 1), now)).toBe(true)
})

test('a malformed header is refused rather than throwing', () => {
  expect(verifySignature(secret, body, 'nonsense', 1_700_000_000)).toBe(false)
  expect(verifySignature(secret, body, 't=abc,v1=zz', 1_700_000_000)).toBe(false)
  expect(verifySignature(secret, body, '', 1_700_000_000)).toBe(false)
})
