import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createApiKey } from '@/lib/auth/api-keys'
import { createList } from '@/lib/contacts/lists'
import { GET as listContacts, POST as postContact } from '@/app/api/v1/contacts/route'
import { DELETE as deleteContact, GET as getContact } from '@/app/api/v1/contacts/[id]/route'
import { POST as unsubscribe } from '@/app/api/v1/contacts/[id]/unsubscribe/route'

let token: string
let orgId: string
const req = (method: string, path: string, body?: unknown, auth = `Bearer ${token}`) =>
  new Request(`http://localhost${path}`, { method, headers: { 'content-type': 'application/json', authorization: auth }, body: body === undefined ? undefined : JSON.stringify(body) })
const params = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(async () => {
  await resetDatabase()
  const { org } = await createTestOrg()
  orgId = org.id
  token = (await createApiKey(orgId, 'test', ['read', 'write'])).token
  await createList(orgId, { name: 'News' })
})

test('upsert returns 201 then 200, lists memberships and rejects unknown lists', async () => {
  const created = await postContact(req('POST', '/api/v1/contacts', { email: 'Ola@Example.com', firstName: 'Ola', tags: ['vip'], attributes: { plan: 'pro' }, lists: ['news'] }))
  expect(created.status).toBe(201)
  const body = await created.json()
  expect(body).toMatchObject({ email: 'ola@example.com', firstName: 'Ola', tags: ['vip'], attributes: { plan: 'pro' }, status: 'active', lists: [{ slug: 'news', status: 'subscribed' }] })
  const updated = await postContact(req('POST', '/api/v1/contacts', { email: 'ola@example.com', lastName: 'N' }))
  expect(updated.status).toBe(200)
  expect((await updated.json()).lastName).toBe('N')
  const bad = await postContact(req('POST', '/api/v1/contacts', { email: 'x@x.io', lists: ['nope'] }))
  expect(bad.status).toBe(422)
  expect((await bad.json()).error.code).toBe('list_not_found')
  const invalid = await postContact(req('POST', '/api/v1/contacts', { email: 'nope' }))
  expect(invalid.status).toBe(400)
  expect((await postContact(req('POST', '/api/v1/contacts', { email: 'a@x.io' }, 'Bearer nope'))).status).toBe(401)
})

test('list filters and paginates; detail and delete are tenant scoped', async () => {
  for (const email of ['a@x.io', 'b@x.io', 'c@y.io']) await postContact(req('POST', '/api/v1/contacts', { email, tags: email.startsWith('a') ? ['vip'] : [], lists: email.endsWith('x.io') ? ['news'] : [] }))
  expect((await (await listContacts(req('GET', '/api/v1/contacts?tag=vip'))).json()).data.map((c: { email: string }) => c.email)).toEqual(['a@x.io'])
  expect((await (await listContacts(req('GET', '/api/v1/contacts?list=news'))).json()).data).toHaveLength(2)
  expect((await (await listContacts(req('GET', '/api/v1/contacts?email=c@y.io'))).json()).data).toHaveLength(1)
  expect((await (await listContacts(req('GET', '/api/v1/contacts?status=unsubscribed'))).json()).data).toHaveLength(0)
  const page = await (await listContacts(req('GET', '/api/v1/contacts?limit=2'))).json()
  expect(page.data).toHaveLength(2)
  expect(page.nextCursor).not.toBeNull()
  const rest = await (await listContacts(req('GET', `/api/v1/contacts?limit=2&cursor=${page.nextCursor}`))).json()
  expect(rest.data).toHaveLength(1)
  expect(rest.nextCursor).toBeNull()

  const id = page.data[0].id
  const detail = await getContact(req('GET', `/api/v1/contacts/${id}`), params(id))
  expect(detail.status).toBe(200)
  expect((await detail.json()).lists).toBeDefined()
  const other = await createTestOrg({ slug: 'other', email: 'o@example.com' })
  const otherToken = (await createApiKey(other.org.id, 'k', ['read', 'write'])).token
  expect((await getContact(req('GET', `/api/v1/contacts/${id}`, undefined, `Bearer ${otherToken}`), params(id))).status).toBe(404)
  expect((await deleteContact(req('DELETE', `/api/v1/contacts/${id}`, undefined, `Bearer ${otherToken}`), params(id))).status).toBe(404)
  expect((await deleteContact(req('DELETE', `/api/v1/contacts/${id}`), params(id))).status).toBe(204)
  expect(await testPrisma.contact.count({ where: { organizationId: orgId } })).toBe(2)
})

test('unsubscribe by list or globally', async () => {
  const { id } = await (await postContact(req('POST', '/api/v1/contacts', { email: 'a@x.io', lists: ['news'] }))).json()
  const byList = await unsubscribe(req('POST', `/api/v1/contacts/${id}/unsubscribe`, { list: 'news' }), params(id))
  expect(byList.status).toBe(200)
  expect(await byList.json()).toMatchObject({ status: 'active', lists: [{ slug: 'news', status: 'unsubscribed' }] })
  const resub = await postContact(req('POST', '/api/v1/contacts', { email: 'a@x.io', lists: ['news'] }))
  expect((await resub.json()).lists[0].status).toBe('unsubscribed')
  expect((await unsubscribe(req('POST', `/api/v1/contacts/${id}/unsubscribe`, { list: 'nope' }), params(id))).status).toBe(422)
  const all = await unsubscribe(req('POST', `/api/v1/contacts/${id}/unsubscribe`, {}), params(id))
  const allBody = await all.json()
  expect(allBody.status).toBe('unsubscribed')
  expect(allBody.lists[0].status).toBe('unsubscribed')
  expect((await unsubscribe(req('POST', '/api/v1/contacts/missing/unsubscribe', {}), params('missing'))).status).toBe(404)
})
