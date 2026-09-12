import { beforeEach, expect, test } from 'vitest'
import { testPrisma, resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createApiKey } from '@/lib/auth/api-keys'
import { GET as membersRoute } from '@/app/api/v1/segments/[id]/members/route'
import { GET as historyRoute } from '@/app/api/v1/segments/[id]/history/route'
import { GET as getSegmentRoute } from '@/app/api/v1/segments/[id]/route'
import { sweepSegment } from '@/lib/segments/membership'

let orgId = ''
let key = ''
let segmentId = ''

const proOnly = { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] }

function req(url: string, init: RequestInit = {}) {
  return new Request(url, { ...init, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(init.headers ?? {}) } })
}

const params = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(async () => {
  await resetDatabase()
  const { org } = await createTestOrg({ slug: 'seg', email: 'seg@example.com' })
  orgId = org.id
  key = (await createApiKey(orgId, 'test', ['read', 'write'])).token
  segmentId = (await testPrisma.segment.create({ data: { organizationId: orgId, name: 'Pro', slug: 'pro', filter: proOnly, tracked: true } })).id
})

const contact = (email: string, plan = 'pro') => testPrisma.contact.create({ data: { organizationId: orgId, email, attributes: { plan } } })

test('members returns the stored set with the time each contact entered', async () => {
  await contact('pro@x.io')
  await contact('free@x.io', 'free')
  await sweepSegment(orgId, segmentId)

  const body = await (await membersRoute(req(`http://x/api/v1/segments/${segmentId}/members`), params(segmentId))).json()

  expect(body.data.map((c: { email: string }) => c.email)).toEqual(['pro@x.io'])
  expect(body.data[0].enteredAt).toBeTruthy()
  expect(body.nextCursor).toBeNull()
})

// Slice 5 shipped this bug on /contacts: a page-sized result reported no next page because the
// over-fetch was clamped back to the requested page size.
test('a full page of members still reports a next page', async () => {
  await testPrisma.contact.createMany({
    data: Array.from({ length: 101 }, (_, i) => ({ organizationId: orgId, email: `bulk-${String(i).padStart(3, '0')}@x.io`, attributes: { plan: 'pro' } })),
  })
  await sweepSegment(orgId, segmentId)

  const body = await (await membersRoute(req(`http://x/api/v1/segments/${segmentId}/members?limit=100`), params(segmentId))).json()

  expect(body.data).toHaveLength(100)
  expect(body.nextCursor).toBe(body.data[99].id)

  const next = await (await membersRoute(req(`http://x/api/v1/segments/${segmentId}/members?limit=100&cursor=${body.nextCursor}`), params(segmentId))).json()
  expect(next.data).toHaveLength(1)
  expect(next.nextCursor).toBeNull()
})

// The stored set, not a live evaluation. An untracked segment stores nothing, whatever matches its filter.
test('an untracked segment has no members even when contacts match it', async () => {
  await contact('pro@x.io')
  const untracked = await testPrisma.segment.create({ data: { organizationId: orgId, name: 'Off', slug: 'off', filter: proOnly } })

  const body = await (await membersRoute(req(`http://x/api/v1/segments/${untracked.id}/members`), params(untracked.id))).json()

  expect(body.data).toEqual([])
})

test('a members cursor from another organization yields an empty page', async () => {
  const other = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  const foreign = await testPrisma.contact.create({ data: { organizationId: other.org.id, email: 'theirs@x.io', attributes: { plan: 'pro' } } })
  await contact('pro@x.io')
  await sweepSegment(orgId, segmentId)

  const body = await (await membersRoute(req(`http://x/api/v1/segments/${segmentId}/members?cursor=${foreign.id}`), params(segmentId))).json()

  expect(body.data).toEqual([])
})

test('history returns the snapshots newest first', async () => {
  await contact('pro@x.io')
  await sweepSegment(orgId, segmentId)
  await contact('pro2@x.io')
  await sweepSegment(orgId, segmentId)

  const body = await (await historyRoute(req(`http://x/api/v1/segments/${segmentId}/history`), params(segmentId))).json()

  expect(body.data).toMatchObject([{ size: 2, entered: 1, exited: 0 }, { size: 1, entered: 0, exited: 0 }])
})

test('the segment view carries tracking, the member count and the last sweep', async () => {
  await contact('pro@x.io')
  await sweepSegment(orgId, segmentId)

  const body = await (await getSegmentRoute(req(`http://x/api/v1/segments/${segmentId}`), params(segmentId))).json()

  expect(body).toMatchObject({ tracked: true, memberCount: 1 })
  expect(body.lastSweptAt).toBeTruthy()
})

test('an untracked segment reports no member count rather than zero', async () => {
  const untracked = await testPrisma.segment.create({ data: { organizationId: orgId, name: 'Off', slug: 'off', filter: proOnly } })

  const body = await (await getSegmentRoute(req(`http://x/api/v1/segments/${untracked.id}`), params(untracked.id))).json()

  expect(body).toMatchObject({ tracked: false, memberCount: null, lastSweptAt: null })
})

test('a foreign segment is not found on either route', async () => {
  const other = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  const theirs = await testPrisma.segment.create({ data: { organizationId: other.org.id, name: 'Theirs', slug: 'theirs', filter: proOnly, tracked: true } })

  expect((await membersRoute(req(`http://x/api/v1/segments/${theirs.id}/members`), params(theirs.id))).status).toBe(404)
  expect((await historyRoute(req(`http://x/api/v1/segments/${theirs.id}/history`), params(theirs.id))).status).toBe(404)
})

test('both routes refuse a send-scoped key and accept a read-scoped one', async () => {
  const sendKey = (await createApiKey(orgId, 's', ['send'])).token
  const readKey = (await createApiKey(orgId, 'r', ['read'])).token
  const withKey = (token: string, path: string) => new Request(`http://x/api/v1/segments/${segmentId}/${path}`, { headers: { authorization: `Bearer ${token}` } })

  for (const [route, path] of [[membersRoute, 'members'], [historyRoute, 'history']] as const) {
    expect((await route(withKey(sendKey, path), params(segmentId))).status).toBe(403)
    expect((await route(withKey(readKey, path), params(segmentId))).status).toBe(200)
  }
})
