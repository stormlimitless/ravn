import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { sweepSegment } from '@/lib/segments/membership'
import { MAX_HISTORY, segmentHistory } from '@/lib/segments/snapshots'
import type { Filter } from '@/lib/segments/schemas'

let orgId = ''
let segmentId = ''

const proOnly: Filter = { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] }

beforeEach(async () => {
  await resetDatabase()
  const { org } = await createTestOrg()
  orgId = org.id
  const segment = await testPrisma.segment.create({ data: { organizationId: orgId, name: 'Pro', slug: 'pro', filter: proOnly, tracked: true } })
  segmentId = segment.id
})

const contact = (email: string, plan: string) => testPrisma.contact.create({ data: { organizationId: orgId, email, attributes: { plan } } })
const snapshots = () => testPrisma.segmentSnapshot.findMany({ where: { segmentId }, orderBy: { at: 'asc' } })

test('the seed records the size it started from', async () => {
  await contact('pro@x.io', 'pro')
  await sweepSegment(orgId, segmentId)

  expect(await snapshots()).toMatchObject([{ size: 1, entered: 0, exited: 0 }])
})

test('a sweep that moved contacts records the size and both counts', async () => {
  await sweepSegment(orgId, segmentId)
  await contact('a@x.io', 'pro')
  await contact('b@x.io', 'pro')

  await sweepSegment(orgId, segmentId)

  expect(await snapshots()).toMatchObject([{ size: 0, entered: 0, exited: 0 }, { size: 2, entered: 2, exited: 0 }])
})

test('a sweep that moved nothing records nothing, until a day has passed', async () => {
  await sweepSegment(orgId, segmentId)
  await sweepSegment(orgId, segmentId)
  expect(await snapshots()).toHaveLength(1)

  await testPrisma.segmentSnapshot.updateMany({ where: { segmentId }, data: { at: new Date(Date.now() - 25 * 60 * 60 * 1000) } })
  await sweepSegment(orgId, segmentId)
  expect(await snapshots()).toHaveLength(2)
})

// A difference of sizes would report nothing for a sweep that swapped two contacts for two others,
// which is the week's whole story for a segment that churns.
test('the counts are what the sweep moved, not the difference between two sizes', async () => {
  const leaving = [await contact('out1@x.io', 'pro'), await contact('out2@x.io', 'pro')]
  await sweepSegment(orgId, segmentId)
  await testPrisma.contact.updateMany({ where: { id: { in: leaving.map((c) => c.id) } }, data: { attributes: { plan: 'free' } } })
  await contact('in1@x.io', 'pro')
  await contact('in2@x.io', 'pro')

  await sweepSegment(orgId, segmentId)

  expect((await snapshots())[1]).toMatchObject({ size: 2, entered: 2, exited: 2 })
})

test('history comes back newest first, bounded, and never crosses an organization', async () => {
  const { org: other } = await createTestOrg({ slug: 'other', email: 'other@example.com' })
  await testPrisma.segmentSnapshot.createMany({
    data: Array.from({ length: MAX_HISTORY + 5 }, (_, i) => ({ organizationId: orgId, segmentId, size: i, entered: 0, exited: 0, at: new Date(Date.now() - i * 60_000) })),
  })

  const page = await segmentHistory(orgId, segmentId)
  expect(page).toHaveLength(MAX_HISTORY)
  expect(page[0].size).toBe(0)
  expect(page[1].size).toBe(1)

  expect(await segmentHistory(other.id, segmentId)).toEqual([])
})

test('a limit is honoured and clamped to the maximum', async () => {
  await testPrisma.segmentSnapshot.createMany({
    data: Array.from({ length: 10 }, (_, i) => ({ organizationId: orgId, segmentId, size: i, entered: 0, exited: 0, at: new Date(Date.now() - i * 60_000) })),
  })

  expect(await segmentHistory(orgId, segmentId, { limit: 3 })).toHaveLength(3)
  expect(await segmentHistory(orgId, segmentId, { limit: 5000 })).toHaveLength(10)
})
