import { beforeEach, expect, test } from 'vitest'
import { testPrisma, resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import {
  countSegment,
  createSegment,
  deleteSegment,
  getSegment,
  listSegments,
  matchesFilter,
  previewSegment,
  updateSegment,
} from '@/lib/segments/segments'
import type { Filter } from '@/lib/segments/schemas'

let orgId = ''
let userId = ''
let proId = ''
let freeId = ''

const proOnly: Filter = { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] }

beforeEach(async () => {
  await resetDatabase()
  const { org, user } = await createTestOrg({ slug: 'seg', email: 'seg@example.com' })
  orgId = org.id
  userId = user.id
  proId = (await testPrisma.contact.create({ data: { organizationId: orgId, email: 'pro@x.io', attributes: { plan: 'pro' } } })).id
  freeId = (await testPrisma.contact.create({ data: { organizationId: orgId, email: 'free@x.io', attributes: { plan: 'free' } } })).id
})

test('creates a segment with a slug derived from its name', async () => {
  const segment = await createSegment(orgId, userId, { name: 'Pro Customers', filter: proOnly })
  expect(segment.slug).toBe('pro-customers')
  expect(await countSegment(orgId, segment.filter as Filter)).toBe(1)
})

test('refuses a duplicate slug within one organization but allows it across two', async () => {
  await createSegment(orgId, userId, { name: 'Pro', filter: proOnly })
  await expect(createSegment(orgId, userId, { name: 'Pro', filter: proOnly })).rejects.toMatchObject({ code: 'slug_taken' })
  const other = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  await expect(createSegment(other.org.id, other.user.id, { name: 'Pro', filter: proOnly })).resolves.toBeTruthy()
})

test('reads, updates and lists are scoped to the organization', async () => {
  const segment = await createSegment(orgId, userId, { name: 'Pro', filter: proOnly })
  const other = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  expect(await getSegment(other.org.id, segment.id)).toBeNull()
  await expect(updateSegment(other.org.id, segment.id, { name: 'Hijacked', filter: proOnly })).rejects.toMatchObject({ code: 'not_found' })
  await expect(deleteSegment(other.org.id, segment.id)).rejects.toMatchObject({ code: 'not_found' })
  expect((await listSegments(other.org.id)).items).toEqual([])
  // The row must still be intact after every refused write.
  expect(await getSegment(orgId, segment.id)).toMatchObject({ name: 'Pro' })
})

test('a cursor from another organization yields an empty page rather than another tenant rows', async () => {
  const segment = await createSegment(orgId, userId, { name: 'Pro', filter: proOnly })
  const other = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  await createSegment(other.org.id, other.user.id, { name: 'Theirs', filter: proOnly })
  expect((await listSegments(other.org.id, { cursor: segment.id })).items).toEqual([])
})

test('deleting is refused while an unfinished campaign uses the segment', async () => {
  const segment = await createSegment(orgId, userId, { name: 'Pro', filter: proOnly })
  const list = await testPrisma.list.create({ data: { organizationId: orgId, name: 'News', slug: 'news' } })
  const campaign = await testPrisma.campaign.create({
    data: { organizationId: orgId, name: 'C', subject: 's', from: 'a@b.io', listId: list.id, segmentId: segment.id, createdById: userId, state: 'draft' },
  })
  await expect(deleteSegment(orgId, segment.id)).rejects.toMatchObject({ code: 'segment_in_use' })
  await testPrisma.campaign.update({ where: { id: campaign.id }, data: { state: 'sent' } })
  await deleteSegment(orgId, segment.id)
  expect(await getSegment(orgId, segment.id)).toBeNull()
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id: campaign.id } })).segmentId).toBeNull()
})

test('preview pages by id and returns only matching contacts', async () => {
  const page = await previewSegment(orgId, proOnly, { limit: 25 })
  expect(page.map((c) => c.email)).toEqual(['pro@x.io'])
})

// This is the design's central claim: the set question and the single-contact question are the same query.
test('matchesFilter agrees with previewSegment for every condition kind', async () => {
  const list = await testPrisma.list.create({ data: { organizationId: orgId, name: 'News', slug: 'news' } })
  await testPrisma.listMembership.create({ data: { organizationId: orgId, contactId: proId, listId: list.id } })
  await testPrisma.contact.update({ where: { id: proId }, data: { tags: ['vip'] } })
  await testPrisma.event.create({ data: { organizationId: orgId, contactId: proId, name: 'order.placed', occurredAt: new Date() } })
  const message = await testPrisma.message.create({
    data: { organizationId: orgId, contactId: proId, to: ['pro@x.io'], from: 'a@b.io', subject: 'x', html: '<p>x</p>', text: 'x', state: 'sent' },
  })
  await testPrisma.messageEvent.create({ data: { messageId: message.id, type: 'open', payload: {}, occurredAt: new Date() } })

  const cases: Filter[] = [
    { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] },
    { all: [{ kind: 'tag', op: 'has', value: 'vip' }] },
    { all: [{ kind: 'list', op: 'subscribed', listId: list.id }] },
    { all: [{ kind: 'status', value: ['active'] }] },
    { all: [{ kind: 'created', op: 'within_days', days: 30 }] },
    { all: [{ kind: 'event', op: 'did', name: 'order.placed', withinDays: 30, atLeast: 1 }] },
    { all: [{ kind: 'engagement', op: 'opened', negate: false, withinDays: 30 }] },
  ]

  for (const filter of cases) {
    const emails = (await previewSegment(orgId, filter, { limit: 25 })).map((c) => c.email)
    expect(emails, JSON.stringify(filter)).toContain('pro@x.io')
    expect(await matchesFilter(orgId, proId, filter), JSON.stringify(filter)).toBe(true)
    // free@x.io matches the status and created cases legitimately; assert disagreement only where it should not match.
    if (!emails.includes('free@x.io')) expect(await matchesFilter(orgId, freeId, filter), JSON.stringify(filter)).toBe(false)
  }
})

test('matchesFilter refuses a contact belonging to another organization', async () => {
  const other = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  expect(await matchesFilter(other.org.id, proId, proOnly)).toBe(false)
})
