import { beforeEach, expect, test } from 'vitest'
import { testPrisma, resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createApiKey } from '@/lib/auth/api-keys'
import { GET as listSegmentsRoute, POST as createSegmentRoute } from '@/app/api/v1/segments/route'
import { DELETE as deleteSegmentRoute, GET as getSegmentRoute, PUT as putSegmentRoute } from '@/app/api/v1/segments/[id]/route'
import { GET as segmentContactsRoute } from '@/app/api/v1/segments/[id]/contacts/route'

let orgId = ''
let key = ''

const proOnly = { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] }

function req(url: string, init: RequestInit = {}) {
  return new Request(url, { ...init, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(init.headers ?? {}) } })
}

beforeEach(async () => {
  await resetDatabase()
  const { org } = await createTestOrg({ slug: 'seg', email: 'seg@example.com' })
  orgId = org.id
  key = (await createApiKey(orgId, 'test', ['read', 'write'])).token
  await testPrisma.contact.create({ data: { organizationId: orgId, email: 'pro@x.io', attributes: { plan: 'pro' } } })
  await testPrisma.contact.create({ data: { organizationId: orgId, email: 'free@x.io', attributes: { plan: 'free' } } })
})

test('creates, reads, updates and deletes a segment', async () => {
  const created = await createSegmentRoute(req('http://x/api/v1/segments', { method: 'POST', body: JSON.stringify({ name: 'Pro', filter: proOnly }) }))
  expect(created.status).toBe(201)
  const body = await created.json()
  expect(body).toMatchObject({ name: 'Pro', slug: 'pro' })
  expect(body.filter).toEqual(proOnly)

  const read = await getSegmentRoute(req(`http://x/api/v1/segments/${body.id}`), { params: Promise.resolve({ id: body.id }) })
  expect((await read.json()).name).toBe('Pro')

  const updated = await putSegmentRoute(req(`http://x/api/v1/segments/${body.id}`, { method: 'PUT', body: JSON.stringify({ name: 'Pro plans', filter: proOnly }) }), { params: Promise.resolve({ id: body.id }) })
  expect(await updated.json()).toMatchObject({ name: 'Pro plans', slug: 'pro-plans' })

  const removed = await deleteSegmentRoute(req(`http://x/api/v1/segments/${body.id}`, { method: 'DELETE' }), { params: Promise.resolve({ id: body.id }) })
  expect(removed.status).toBe(204)
})

test('returns the matching contacts, paged', async () => {
  const created = await createSegmentRoute(req('http://x/api/v1/segments', { method: 'POST', body: JSON.stringify({ name: 'Pro', filter: proOnly }) }))
  const { id } = await created.json()
  const res = await segmentContactsRoute(req(`http://x/api/v1/segments/${id}/contacts`), { params: Promise.resolve({ id }) })
  const body = await res.json()
  expect(body.data.map((c: { email: string }) => c.email)).toEqual(['pro@x.io'])
  expect(body.nextCursor).toBeNull()
})

// The route over-fetches by one to learn whether a next page exists, so the preview has to be
// willing to return one more row than the largest page a caller may ask for.
test('a full page of contacts still reports a next page', async () => {
  await testPrisma.contact.createMany({
    data: Array.from({ length: 101 }, (_, i) => ({ organizationId: orgId, email: `bulk-${String(i).padStart(3, '0')}@x.io`, attributes: { plan: 'pro' } })),
  })
  const created = await createSegmentRoute(req('http://x/api/v1/segments', { method: 'POST', body: JSON.stringify({ name: 'Pro', filter: proOnly }) }))
  const { id } = await created.json()
  const res = await segmentContactsRoute(req(`http://x/api/v1/segments/${id}/contacts?limit=100`), { params: Promise.resolve({ id }) })
  const body = await res.json()
  expect(body.data).toHaveLength(100)
  expect(body.nextCursor).toBe(body.data[99].id)
})

test('rejects an invalid filter with a validation error rather than a 500', async () => {
  const res = await createSegmentRoute(req('http://x/api/v1/segments', { method: 'POST', body: JSON.stringify({ name: 'Bad', filter: { all: [{ kind: 'attribute', path: 'a.b.c.d', op: 'exists' }] } }) }))
  expect(res.status).toBe(400)
  expect((await res.json()).error.code).toBe('validation_error')
})

test('a duplicate name is a conflict rather than a second segment', async () => {
  const body = JSON.stringify({ name: 'Pro', filter: proOnly })
  await createSegmentRoute(req('http://x/api/v1/segments', { method: 'POST', body }))
  const again = await createSegmentRoute(req('http://x/api/v1/segments', { method: 'POST', body }))
  expect(again.status).toBe(409)
  expect((await again.json()).error.code).toBe('slug_taken')
  expect(await testPrisma.segment.count({ where: { organizationId: orgId } })).toBe(1)
})

test('deleting a segment an unfinished campaign uses is a conflict', async () => {
  const created = await createSegmentRoute(req('http://x/api/v1/segments', { method: 'POST', body: JSON.stringify({ name: 'Pro', filter: proOnly }) }))
  const { id } = await created.json()
  const { user } = await createTestOrg({ slug: 'author', email: 'author@example.com' })
  const list = await testPrisma.list.create({ data: { organizationId: orgId, name: 'News', slug: 'news' } })
  await testPrisma.campaign.create({
    data: { organizationId: orgId, name: 'C', subject: 's', from: 'a@b.io', listId: list.id, segmentId: id, createdById: user.id, state: 'sending' },
  })
  const res = await deleteSegmentRoute(req(`http://x/api/v1/segments/${id}`, { method: 'DELETE' }), { params: Promise.resolve({ id }) })
  expect(res.status).toBe(409)
  expect((await res.json()).error.code).toBe('segment_in_use')
  // The refusal must leave the segment intact, not half-delete it.
  expect(await testPrisma.segment.findUnique({ where: { id } })).not.toBeNull()
})

test('a foreign segment is not found rather than returned', async () => {
  const other = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  const theirs = await testPrisma.segment.create({ data: { organizationId: other.org.id, createdById: other.user.id, name: 'Theirs', slug: 'theirs', filter: proOnly } })
  const res = await getSegmentRoute(req(`http://x/api/v1/segments/${theirs.id}`), { params: Promise.resolve({ id: theirs.id }) })
  expect(res.status).toBe(404)
})

test('a cursor belonging to another organization yields an empty page', async () => {
  const other = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  const theirs = await testPrisma.segment.create({ data: { organizationId: other.org.id, createdById: other.user.id, name: 'Theirs', slug: 'theirs', filter: proOnly } })
  await createSegmentRoute(req('http://x/api/v1/segments', { method: 'POST', body: JSON.stringify({ name: 'Pro', filter: proOnly }) }))
  const res = await listSegmentsRoute(req(`http://x/api/v1/segments?cursor=${theirs.id}`))
  expect((await res.json()).data).toEqual([])
})

test('a contacts cursor is checked against the organization before it reaches the query', async () => {
  const other = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  const foreign = await testPrisma.contact.create({ data: { organizationId: other.org.id, email: 'theirs@x.io', attributes: { plan: 'pro' } } })
  const created = await createSegmentRoute(req('http://x/api/v1/segments', { method: 'POST', body: JSON.stringify({ name: 'Pro', filter: proOnly }) }))
  const { id } = await created.json()
  const res = await segmentContactsRoute(req(`http://x/api/v1/segments/${id}/contacts?cursor=${foreign.id}`), { params: Promise.resolve({ id }) })
  expect((await res.json()).data).toEqual([])
})

test('a read-scoped key cannot create and a send-scoped key cannot read', async () => {
  const readKey = (await createApiKey(orgId, 'r', ['read'])).token
  const denied = await createSegmentRoute(new Request('http://x/api/v1/segments', { method: 'POST', headers: { authorization: `Bearer ${readKey}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Pro', filter: proOnly }) }))
  expect(denied.status).toBe(403)
  const sendKey = (await createApiKey(orgId, 's', ['send'])).token
  const listDenied = await listSegmentsRoute(new Request('http://x/api/v1/segments', { headers: { authorization: `Bearer ${sendKey}` } }))
  expect(listDenied.status).toBe(403)
})
