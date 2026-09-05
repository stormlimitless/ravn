import { afterEach, expect, test } from 'vitest'
import { signUnsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken } from '@/lib/campaigns/unsubscribe'

const original = process.env.RAVN_ENCRYPTION_KEY
afterEach(() => {
  process.env.RAVN_ENCRYPTION_KEY = original
})

const claims = { contactId: 'ckcontact1', listId: 'cklist1', campaignId: 'ckcampaign1' }

test('round-trips claims and is url safe', () => {
  const token = signUnsubscribeToken(claims)
  expect(token).toMatch(/^[A-Za-z0-9_-]+$/)
  expect(verifyUnsubscribeToken(token)).toEqual(claims)
  expect(unsubscribeUrl(token)).toBe(`http://localhost:3000/u/${token}`)
})

test('rejects tampered, malformed and foreign-key tokens', () => {
  const token = signUnsubscribeToken(claims)
  const decoded = Buffer.from(token, 'base64url').toString('utf8')
  const tampered = Buffer.from(decoded.replace('ckcontact1', 'ckcontact2'), 'utf8').toString('base64url')
  expect(verifyUnsubscribeToken(tampered)).toBeNull()
  expect(verifyUnsubscribeToken('')).toBeNull()
  expect(verifyUnsubscribeToken('not-base64!!')).toBeNull()
  expect(verifyUnsubscribeToken(Buffer.from('a.b.c', 'utf8').toString('base64url'))).toBeNull()
  process.env.RAVN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64')
  expect(verifyUnsubscribeToken(token)).toBeNull()
})
