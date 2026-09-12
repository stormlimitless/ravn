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
  trackSegment,
  updateSegment,
} from '@/lib/segments/segments'
import { MAX_TRACKED_SEGMENTS, sweepSegment } from '@/lib/segments/membership'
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

test('tracking a segment leaves it unseeded, and untracking clears what it collected', async () => {
  const segment = await createSegment(orgId, userId, { name: 'Pro', filter: proOnly })

  await trackSegment(orgId, segment.id, true)
  expect(await getSegment(orgId, segment.id)).toMatchObject({ tracked: true, seededAt: null })

  await sweepSegment(orgId, segment.id)
  expect(await testPrisma.segmentMembership.count({ where: { segmentId: segment.id } })).toBe(1)

  await trackSegment(orgId, segment.id, false)
  expect(await getSegment(orgId, segment.id)).toMatchObject({ tracked: false, seededAt: null })
  expect(await testPrisma.segmentMembership.count({ where: { segmentId: segment.id } })).toBe(0)
})

// The cap is what keeps the five-minute pass a cost an operator can reason about.
test('the cap counts per organization, and the one past it is refused', async () => {
  const ids: string[] = []
  for (let i = 0; i < MAX_TRACKED_SEGMENTS; i++) {
    const s = await createSegment(orgId, userId, { name: `S${i}`, filter: proOnly })
    await trackSegment(orgId, s.id, true)
    ids.push(s.id)
  }
  const extra = await createSegment(orgId, userId, { name: 'One too many', filter: proOnly })
  await expect(trackSegment(orgId, extra.id, true)).rejects.toMatchObject({ code: 'too_many_tracked' })
  expect(await getSegment(orgId, extra.id)).toMatchObject({ tracked: false })

  // Already-tracked stays tracked: re-tracking one of the twenty is not the twenty-first.
  await expect(trackSegment(orgId, ids[0], true)).resolves.toBeTruthy()

  const other = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  const theirs = await createSegment(other.org.id, other.user.id, { name: 'Theirs', filter: proOnly })
  await expect(trackSegment(other.org.id, theirs.id, true)).resolves.toBeTruthy()
})

// onDelete: Restrict does not care about automation state, so the library must not promise
// something the database will veto.
test('deleting is refused while any automation triggers on the segment, draft included', async () => {
  for (const state of ['active', 'draft'] as const) {
    const segment = await createSegment(orgId, userId, { name: `Trigger ${state}`, filter: proOnly })
    const automation = await testPrisma.automation.create({
      data: { organizationId: orgId, createdById: userId, name: state, state, triggerType: 'segment_entered', triggerSegmentId: segment.id, steps: [] },
    })
    await expect(deleteSegment(orgId, segment.id)).rejects.toMatchObject({ code: 'segment_is_trigger' })
    await testPrisma.automation.delete({ where: { id: automation.id } })
    await deleteSegment(orgId, segment.id)
    expect(await getSegment(orgId, segment.id)).toBeNull()
  }
})

test('a segment used by both a campaign and an automation reports the trigger first', async () => {
  const segment = await createSegment(orgId, userId, { name: 'Both', filter: proOnly })
  const list = await testPrisma.list.create({ data: { organizationId: orgId, name: 'News', slug: 'news' } })
  await testPrisma.campaign.create({
    data: { organizationId: orgId, name: 'C', subject: 's', from: 'a@b.io', listId: list.id, segmentId: segment.id, createdById: userId, state: 'draft' },
  })
  await testPrisma.automation.create({
    data: { organizationId: orgId, createdById: userId, name: 'A', state: 'active', triggerType: 'segment_exited', triggerSegmentId: segment.id, steps: [] },
  })
  await expect(deleteSegment(orgId, segment.id)).rejects.toMatchObject({ code: 'segment_is_trigger' })
})
