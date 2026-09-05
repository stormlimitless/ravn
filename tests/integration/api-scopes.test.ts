import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { createApiKey } from '@/lib/auth/api-keys'
import { hasScope } from '@/lib/auth/scopes'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { GET as listEmails, POST as sendEmail } from '@/app/api/v1/emails/route'
import { GET as listContacts, POST as createContact } from '@/app/api/v1/contacts/route'

beforeEach(async () => {
  await resetDatabase()
  setQueue(new MemoryQueue())
})
afterEach(() => setQueue(null))

function req(token: string, method: 'GET' | 'POST', url: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
}

test('an empty scope array keeps full access', () => {
  expect(hasScope([], 'read')).toBe(true)
  expect(hasScope([], 'send')).toBe(true)
  expect(hasScope([], 'write')).toBe(true)
})

test('a granted scope allows only itself', () => {
  expect(hasScope(['read'], 'read')).toBe(true)
  expect(hasScope(['read'], 'send')).toBe(false)
  expect(hasScope(['read', 'write'], 'write')).toBe(true)
})

test('a read-only key can list but cannot send or write', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'scope-a' })
  const { token } = await createApiKey(f.orgId, 'reader', ['read'])

  expect((await listEmails(req(token, 'GET', 'http://t/api/v1/emails'))).status).toBe(200)

  const send = await sendEmail(req(token, 'POST', 'http://t/api/v1/emails', { to: ['a@x.io'], subject: 'Hi', html: '<p>Hi</p>' }))
  expect(send.status).toBe(403)
  expect((await send.json()).error.code).toBe('forbidden')

  const write = await createContact(req(token, 'POST', 'http://t/api/v1/contacts', { email: 'a@x.io' }))
  expect(write.status).toBe(403)
})

test('a send-only key can send but cannot list', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'scope-b' })
  const { token } = await createApiKey(f.orgId, 'sender', ['send'])
  expect((await listContacts(req(token, 'GET', 'http://t/api/v1/contacts'))).status).toBe(403)
  // Asserted here rather than through a list-back, which would pass even if the send had been refused.
  const sent = await sendEmail(req(token, 'POST', 'http://t/api/v1/emails', { to: ['a@x.io'], subject: 'Hi', html: '<p>Hi</p>' }))
  expect(sent.status).toBeLessThan(400)
})

test('a key cannot be created with no scopes, because an empty array means full access', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'scope-d' })
  await expect(createApiKey(f.orgId, 'empty', [])).rejects.toThrow(/at least one scope/)
})

test('a legacy key with no scopes can do everything', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'scope-c' })
  const { token, id } = await createApiKey(f.orgId, 'legacy', ['read'])
  await testPrisma.apiKey.update({ where: { id }, data: { scopes: [] } })
  expect((await listContacts(req(token, 'GET', 'http://t/api/v1/contacts'))).status).toBe(200)
  expect((await createContact(req(token, 'POST', 'http://t/api/v1/contacts', { email: 'b@x.io' }))).status).toBeLessThan(400)
})
