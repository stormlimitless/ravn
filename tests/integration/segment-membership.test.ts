import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { MemoryQueue } from '@/lib/queue/memory'
import { SURGE_CAP, sweepOrganizationSegments, sweepSegment } from '@/lib/segments/membership'
import { updateSegment } from '@/lib/segments/segments'
import type { Filter } from '@/lib/segments/schemas'

let orgId = ''
let userId = ''

const proOnly: Filter = { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] }

beforeEach(async () => {
  await resetDatabase()
  const { org, user } = await createTestOrg()
  orgId = org.id
  userId = user.id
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

async function enteredAutomation(segmentId: string, state: 'active' | 'draft' = 'active') {
  return testPrisma.automation.create({
    data: {
      organizationId: orgId,
      createdById: userId,
      name: 'On entry',
      state,
      triggerType: 'segment_entered',
      triggerSegmentId: segmentId,
      steps: [{ type: 'send', subject: 'Hi', from: 'news@acme.io', html: '<p>Hi</p>' }],
    },
  })
}

test('the organization pass sweeps tracked segments and leaves untracked ones alone', async () => {
  await contact('pro@x.io', { plan: 'pro' })
  const tracked = await trackedSegment(proOnly)
  const untracked = await testPrisma.segment.create({ data: { organizationId: orgId, name: 'off', slug: 'off', filter: proOnly } })

  await sweepOrganizationSegments(orgId, { queue: new MemoryQueue() })

  expect(await membersOf(tracked.id)).toHaveLength(1)
  expect(await membersOf(untracked.id)).toEqual([])
  expect((await testPrisma.segment.findUniqueOrThrow({ where: { id: untracked.id } })).lastSweptAt).toBeNull()
})

// Nulls first so a segment that has not been swept yet goes ahead of every segment that already
// carries a timestamp, rather than queueing behind all of them.
test('the pass takes the least recently swept segment first, never-swept ones ahead of all', async () => {
  const day = 24 * 60 * 60 * 1000
  const stamps = { older: new Date(Date.now() - 2 * day), never: null, newer: new Date(Date.now() - day) }
  const automations = new Map<string, string>()
  for (const [slug, lastSweptAt] of Object.entries(stamps)) {
    const segment = await trackedSegment(proOnly, orgId, slug)
    const automation = await enteredAutomation(segment.id)
    automations.set(automation.id, slug)
    await sweepSegment(orgId, segment.id)
    await testPrisma.segment.update({ where: { id: segment.id }, data: { lastSweptAt } })
  }
  await contact('pro@x.io', { plan: 'pro' })

  const queue = new MemoryQueue()
  await sweepOrganizationSegments(orgId, { queue })

  const runIds = queue.jobs.map((j) => (j.data as { runId: string }).runId)
  const runs = await testPrisma.automationRun.findMany({ where: { id: { in: runIds } }, select: { id: true, automationId: true } })
  const byId = new Map(runs.map((r) => [r.id, r.automationId]))
  expect(runIds.map((id) => automations.get(byId.get(id) ?? ''))).toEqual(['never', 'older', 'newer'])
})

test('a segment that throws does not stop the rest of the pass', async () => {
  await contact('pro@x.io', { plan: 'pro' })
  const broken = await testPrisma.segment.create({ data: { organizationId: orgId, name: 'broken', slug: 'broken', filter: { all: [{ kind: 'nonsense' }] }, tracked: true } })
  const healthy = await trackedSegment(proOnly)

  await sweepOrganizationSegments(orgId, { queue: new MemoryQueue() })

  expect(await membersOf(healthy.id)).toHaveLength(1)
  expect(await membersOf(broken.id)).toEqual([])
})

test('membership is maintained even when no automation is listening', async () => {
  const segment = await trackedSegment(proOnly)
  await enteredAutomation(segment.id, 'draft')
  const queue = new MemoryQueue()
  await sweepOrganizationSegments(orgId, { queue })
  await contact('pro@x.io', { plan: 'pro' })

  await sweepOrganizationSegments(orgId, { queue })

  expect(await membersOf(segment.id)).toHaveLength(1)
  expect(await testPrisma.automationRun.count()).toBe(0)
})

test('an entry after the seed starts a run through the pass', async () => {
  const segment = await trackedSegment(proOnly)
  const automation = await enteredAutomation(segment.id)
  const queue = new MemoryQueue()
  await sweepOrganizationSegments(orgId, { queue })
  expect(await testPrisma.automationRun.count()).toBe(0)

  await contact('pro@x.io', { plan: 'pro' })
  await sweepOrganizationSegments(orgId, { queue })

  expect(await testPrisma.automationRun.count({ where: { automationId: automation.id } })).toBe(1)
})

// A thousand entries in one sweep is a data event, not a customer-behaviour event. Firing them would
// be a thousand automation runs off the back of an import or a filter edit that escaped the re-seed.
test('a surge past the cap maintains membership but fires nothing', async () => {
  const segment = await trackedSegment(proOnly)
  const automation = await enteredAutomation(segment.id)
  await sweepSegment(orgId, segment.id)
  await testPrisma.contact.createMany({
    data: Array.from({ length: SURGE_CAP + 1 }, (_, i) => ({ organizationId: orgId, email: `surge${i}@x.io`, attributes: { plan: 'pro' } })),
  })

  const queue = new MemoryQueue()
  await sweepOrganizationSegments(orgId, { queue })

  expect(await testPrisma.segmentMembership.count({ where: { segmentId: segment.id } })).toBe(SURGE_CAP + 1)
  expect(await testPrisma.automationRun.count({ where: { automationId: automation.id } })).toBe(0)
  expect(queue.jobs).toHaveLength(0)
})

test('a sweep at the cap still fires', async () => {
  const segment = await trackedSegment(proOnly)
  const automation = await enteredAutomation(segment.id)
  await sweepSegment(orgId, segment.id)
  await testPrisma.contact.createMany({ data: Array.from({ length: 3 }, (_, i) => ({ organizationId: orgId, email: `ok${i}@x.io`, attributes: { plan: 'pro' } })) })

  await sweepOrganizationSegments(orgId, { queue: new MemoryQueue() })

  expect(await testPrisma.automationRun.count({ where: { automationId: automation.id } })).toBe(3)
})
