import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { sweepSegment } from '@/lib/segments/membership'
import { updateSegment } from '@/lib/segments/segments'
import type { Filter } from '@/lib/segments/schemas'

let orgId = ''

const proOnly: Filter = { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] }

beforeEach(async () => {
  await resetDatabase()
  const { org } = await createTestOrg()
  orgId = org.id
})

async function trackedSegment(filter: Filter, organizationId = orgId, slug = 'pro') {
  return testPrisma.segment.create({ data: { organizationId, name: slug, slug, filter, tracked: true } })
}

async function contact(email: string, data: { plan?: string; createdAt?: Date; organizationId?: string } = {}) {
  return testPrisma.contact.create({
    data: {
      organizationId: data.organizationId ?? orgId,
      email,
      attributes: data.plan ? { plan: data.plan } : {},
      ...(data.createdAt ? { createdAt: data.createdAt } : {}),
    },
  })
}

const membersOf = async (segmentId: string) =>
  (await testPrisma.segmentMembership.findMany({ where: { segmentId }, select: { contactId: true } })).map((m) => m.contactId)

test('the first sweep seeds membership and reports no entries', async () => {
  const pro = await contact('pro@x.io', { plan: 'pro' })
  await contact('free@x.io', { plan: 'free' })
  const segment = await trackedSegment(proOnly)

  const result = await sweepSegment(orgId, segment.id)

  expect(result).toMatchObject({ seeded: true, entered: [], exited: [], size: 1 })
  expect(await membersOf(segment.id)).toEqual([pro.id])
  expect((await testPrisma.segment.findUniqueOrThrow({ where: { id: segment.id } })).seededAt).not.toBeNull()
})

test('a contact that starts matching after the seed is reported once', async () => {
  const later = await contact('later@x.io', { plan: 'free' })
  const segment = await trackedSegment(proOnly)
  await sweepSegment(orgId, segment.id)

  await testPrisma.contact.update({ where: { id: later.id }, data: { attributes: { plan: 'pro' } } })
  expect(await sweepSegment(orgId, segment.id)).toMatchObject({ entered: [later.id], exited: [], seeded: false, size: 1 })
  expect(await sweepSegment(orgId, segment.id)).toMatchObject({ entered: [], exited: [], size: 1 })
})

test('a contact that stops matching leaves, and its row goes with it', async () => {
  const pro = await contact('pro@x.io', { plan: 'pro' })
  const segment = await trackedSegment(proOnly)
  await sweepSegment(orgId, segment.id)

  await testPrisma.contact.update({ where: { id: pro.id }, data: { attributes: { plan: 'free' } } })
  expect(await sweepSegment(orgId, segment.id)).toMatchObject({ entered: [], exited: [pro.id], size: 0 })
  expect(await membersOf(segment.id)).toEqual([])
})

test('a sweep with nothing changed reports nothing', async () => {
  await contact('pro@x.io', { plan: 'pro' })
  const segment = await trackedSegment(proOnly)
  await sweepSegment(orgId, segment.id)

  expect(await sweepSegment(orgId, segment.id)).toMatchObject({ entered: [], exited: [], seeded: false, size: 1 })
})

// The case that justifies a sweep over write-invalidation: the clock moved, nobody wrote a row.
test('a time-based filter drops a contact with no write of any kind', async () => {
  const recent = await contact('recent@x.io')
  const old = await contact('old@x.io', { createdAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) })
  const segment = await trackedSegment({ all: [{ kind: 'created', op: 'within_days', days: 30 }] })

  const result = await sweepSegment(orgId, segment.id)

  expect(result.seeded).toBe(true)
  expect(await membersOf(segment.id)).toEqual([recent.id])
  expect(await membersOf(segment.id)).not.toContain(old.id)
})

test('a sweep never reads or writes another organization', async () => {
  const { org: other } = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  const mine = await contact('pro@x.io', { plan: 'pro' })
  const theirs = await contact('pro@x.io', { plan: 'pro', organizationId: other.id })
  const segment = await trackedSegment(proOnly)
  const theirSegment = await trackedSegment(proOnly, other.id)

  await sweepSegment(orgId, segment.id)
  expect(await membersOf(segment.id)).toEqual([mine.id])
  expect(await membersOf(theirSegment.id)).toEqual([])

  await sweepSegment(other.id, theirSegment.id)
  expect(await membersOf(theirSegment.id)).toEqual([theirs.id])
  expect(await membersOf(segment.id)).toEqual([mine.id])
})

// Entry means the contact changed, not the definition. A new filter can move thousands at once,
// so it re-seeds silently rather than firing for every one of them.
test('editing a filter clears the seed, so the next sweep is a silent re-seed', async () => {
  const segment = await trackedSegment(proOnly)
  await sweepSegment(orgId, segment.id)

  await updateSegment(orgId, segment.id, { name: 'pro', slug: 'pro', filter: { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'free' }] } })

  expect((await testPrisma.segment.findUniqueOrThrow({ where: { id: segment.id } })).seededAt).toBeNull()
  await contact('free@x.io', { plan: 'free' })
  expect(await sweepSegment(orgId, segment.id)).toMatchObject({ seeded: true, entered: [], exited: [] })
})

test('renaming a segment leaves the seed alone, whatever the key order of the filter', async () => {
  const segment = await trackedSegment(proOnly)
  await sweepSegment(orgId, segment.id)
  const seededAt = (await testPrisma.segment.findUniqueOrThrow({ where: { id: segment.id } })).seededAt

  await updateSegment(orgId, segment.id, { name: 'Pro plan', slug: 'pro', filter: { all: [{ op: 'eq', value: 'pro', kind: 'attribute', path: 'plan' }] } as Filter })

  const after = await testPrisma.segment.findUniqueOrThrow({ where: { id: segment.id } })
  expect(after.name).toBe('Pro plan')
  expect(after.seededAt).toEqual(seededAt)
})

test('two sweeps racing insert one row, not two', async () => {
  const segment = await trackedSegment(proOnly)
  await sweepSegment(orgId, segment.id)
  await contact('pro@x.io', { plan: 'pro' })

  const results = await Promise.all([sweepSegment(orgId, segment.id), sweepSegment(orgId, segment.id)])

  expect(await testPrisma.segmentMembership.count({ where: { segmentId: segment.id } })).toBe(1)
  expect(results.flatMap((r) => r.entered)).toHaveLength(1)
})
