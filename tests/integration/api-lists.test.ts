import { beforeEach, expect, test } from 'vitest'
import { resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createApiKey } from '@/lib/auth/api-keys'
import { GET as getLists, POST as postList } from '@/app/api/v1/lists/route'
import { POST as addMember } from '@/app/api/v1/lists/[slug]/contacts/route'
import { DELETE as removeMember } from '@/app/api/v1/lists/[slug]/contacts/[contactId]/route'
import { POST as unsubscribeContact } from '@/app/api/v1/contacts/[id]/unsubscribe/route'

let token: string
const req = (method: string, path: string, body?: unknown) =>
  new Request(`http://localhost${path}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) })
const p = (params: Record<string, string>) => ({ params: Promise.resolve(params) })

beforeEach(async () => {
  await resetDatabase()
  token = (await createApiKey((await createTestOrg()).org.id, 'test', ['read', 'write'])).token
})

test('create and list lists', async () => {
  const created = await postList(req('POST', '/api/v1/lists', { name: 'Weekly News', description: 'Every Monday' }))
  expect(created.status).toBe(201)
  expect(await created.json()).toMatchObject({ slug: 'weekly-news', subscribed: 0, unsubscribed: 0 })
  expect((await postList(req('POST', '/api/v1/lists', { name: 'Weekly News' }))).status).toBe(409)
  expect((await postList(req('POST', '/api/v1/lists', { name: 'x', slug: 'Bad Slug' }))).status).toBe(400)
  const list = await getLists(req('GET', '/api/v1/lists'))
  expect((await list.json()).data).toMatchObject([{ slug: 'weekly-news', name: 'Weekly News' }])
})

test('membership add and remove with outcomes', async () => {
  await postList(req('POST', '/api/v1/lists', { name: 'News' }))
  const first = await addMember(req('POST', '/api/v1/lists/news/contacts', { email: 'A@x.io' }), p({ slug: 'news' }))
  expect(first.status).toBe(201)
  const contact = await first.json()
  expect(contact.email).toBe('a@x.io')
  expect((await addMember(req('POST', '/api/v1/lists/news/contacts', { email: 'a@x.io' }), p({ slug: 'news' }))).status).toBe(200)
  expect((await addMember(req('POST', '/api/v1/lists/nope/contacts', { email: 'a@x.io' }), p({ slug: 'nope' }))).status).toBe(404)
  expect((await removeMember(req('DELETE', `/api/v1/lists/news/contacts/${contact.id}`), p({ slug: 'news', contactId: contact.id }))).status).toBe(204)
  expect((await removeMember(req('DELETE', `/api/v1/lists/news/contacts/missing`), p({ slug: 'news', contactId: 'missing' }))).status).toBe(404)
  const again = await addMember(req('POST', '/api/v1/lists/news/contacts', { email: 'a@x.io' }), p({ slug: 'news' }))
  expect(again.status).toBe(409)
  expect((await again.json()).error.code).toBe('previously_unsubscribed')
  expect((await (await getLists(req('GET', '/api/v1/lists'))).json()).data[0]).toMatchObject({ subscribed: 0, unsubscribed: 1 })
})

test('a globally unsubscribed contact cannot be added to another list', async () => {
  await postList(req('POST', '/api/v1/lists', { name: 'News' }))
  await postList(req('POST', '/api/v1/lists', { name: 'VIP' }))
  const created = await addMember(req('POST', '/api/v1/lists/news/contacts', { email: 'a@x.io' }), p({ slug: 'news' }))
  const contact = await created.json()
  expect((await unsubscribeContact(req('POST', `/api/v1/contacts/${contact.id}/unsubscribe`, {}), p({ id: contact.id }))).status).toBe(200)
  const blocked = await addMember(req('POST', '/api/v1/lists/vip/contacts', { email: 'a@x.io' }), p({ slug: 'vip' }))
  expect(blocked.status).toBe(409)
  expect((await blocked.json()).error.code).toBe('previously_unsubscribed')
})
