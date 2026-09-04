import { expect, test } from 'vitest'
import { handleSnsMessage, isTrustedCertUrl, parseSnsMessage, verifySnsSignature } from '@/lib/ses/sns'
import { MemoryQueue } from '@/lib/queue/memory'
import { publicPem, signed } from '../helpers/sns-sign'

test('trusted cert urls', () => {
  expect(isTrustedCertUrl('https://sns.eu-west-1.amazonaws.com/x.pem')).toBe(true)
  expect(isTrustedCertUrl('https://sns.cn-north-1.amazonaws.com.cn/x.pem')).toBe(true)
  expect(isTrustedCertUrl('http://sns.eu-west-1.amazonaws.com/x.pem')).toBe(false)
  expect(isTrustedCertUrl('https://evil.com/sns.eu-west-1.amazonaws.com/x.pem')).toBe(false)
  expect(isTrustedCertUrl('https://sns.eu-west-1.amazonaws.com.evil.com/x.pem')).toBe(false)
})

test('verifies v1 and v2 signatures and rejects tampering', async () => {
  const fetchCert = async () => publicPem
  expect(await verifySnsSignature(signed({}), fetchCert)).toBe(true)
  expect(await verifySnsSignature(signed({}, '2'), fetchCert)).toBe(true)
  expect(await verifySnsSignature(signed({ Type: 'SubscriptionConfirmation', Token: 't', SubscribeURL: 'https://sns.eu-west-1.amazonaws.com/?Action=Confirm' }), fetchCert)).toBe(true)
  const tampered = { ...signed({}), Message: '{"eventType":"Bounce"}' }
  expect(await verifySnsSignature(tampered, fetchCert)).toBe(false)
  expect(await verifySnsSignature({ ...signed({}), SigningCertURL: 'https://evil.com/x.pem' }, fetchCert)).toBe(false)
})

test('rejects unsupported signature versions', async () => {
  const fetchCert = async () => publicPem
  expect(await verifySnsSignature(signed({}, '3'), fetchCert)).toBe(false)
})

test('parseSnsMessage rejects non-sns bodies', () => {
  expect(parseSnsMessage('not json')).toBeNull()
  expect(parseSnsMessage('{"foo":1}')).toBeNull()
  expect(parseSnsMessage(JSON.stringify(signed({})))?.Type).toBe('Notification')
})

test('parseSnsMessage rejects non-string optional fields', () => {
  const base = signed({})
  expect(parseSnsMessage(JSON.stringify({ ...base, Subject: 1 }))).toBeNull()
  expect(parseSnsMessage(JSON.stringify({ ...base, Token: 1 }))).toBeNull()
  expect(parseSnsMessage(JSON.stringify({ ...base, SubscribeURL: 1 }))).toBeNull()
})

test('handleSnsMessage rejects an untrusted SubscribeURL host', async () => {
  const msg = signed({ Type: 'SubscriptionConfirmation', Token: 't', SubscribeURL: 'https://evil.com/confirm' })
  const result = await handleSnsMessage('org-does-not-exist', msg, { queue: new MemoryQueue(), fetchText: async () => '' })
  expect(result.status).toBe(400)
})
