import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createAutomationFixture, sendStep } from '../helpers/automation'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { activateAutomation, createAutomation } from '@/lib/automations/automations'
import { startRuns } from '@/lib/automations/triggers'
import { MAX_TRACKED_SEGMENTS } from '@/lib/segments/membership'
import type { Filter } from '@/lib/segments/schemas'

let f: Awaited<ReturnType<typeof createAutomationFixture>>
let queue: MemoryQueue
let segmentId = ''

const proOnly: Filter = { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] }

beforeEach(async () => {
  await resetDatabase()
  f = await createAutomationFixture({ contacts: 2 })
  queue = new MemoryQueue()
  setQueue(queue)
  const segment = await testPrisma.segment.create({ data: { organizationId: f.orgId, name: 'Pro', slug: 'pro', filter: proOnly, tracked: true } })
  segmentId = segment.id
})
afterEach(() => setQueue(null))

async function automation(type: 'segment_entered' | 'segment_exited', reentry: 'once' | 'always' = 'once', activate = true) {
  const a = await createAutomation(f.orgId, f.userId, { name: type, trigger: { type, segmentId }, steps: [sendStep()], reentry })
  return activate ? activateAutomation(f.orgId, a.id, { queue }) : a
}

const runCount = (automationId: string) => testPrisma.automationRun.count({ where: { automationId } })

test('entering a segment starts one run', async () => {
  const a = await automation('segment_entered')
  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_entered', segmentId }, queue)
  expect(await runCount(a.id)).toBe(1)
})

test('leaving a segment starts one run', async () => {
  const a = await automation('segment_exited')
  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_exited', segmentId }, queue)
  expect(await runCount(a.id)).toBe(1)
})

// A segment can legitimately select unsubscribed contacts, but a sweep must not start a sending
// automation for them. Leaving one is exactly what a lapsed-contact automation wants to hear about.
test('an unsubscribed contact enters silently but still leaves audibly', async () => {
  const entered = await automation('segment_entered')
  const exited = await automation('segment_exited')
  await testPrisma.contact.update({ where: { id: f.contactIds[0] }, data: { status: 'unsubscribed' } })

  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_entered', segmentId }, queue)
  expect(await runCount(entered.id)).toBe(0)

  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_exited', segmentId }, queue)
  expect(await runCount(exited.id)).toBe(1)
})

test('a bounced contact starts nothing in either direction', async () => {
  const entered = await automation('segment_entered')
  const exited = await automation('segment_exited')
  await testPrisma.contact.update({ where: { id: f.contactIds[0] }, data: { status: 'bounced' } })

  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_entered', segmentId }, queue)
  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_exited', segmentId }, queue)
  expect(await runCount(entered.id)).toBe(0)
  expect(await runCount(exited.id)).toBe(0)
})

test('reentry once means a contact that leaves and comes back starts no second run', async () => {
  const a = await automation('segment_entered', 'once')
  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_entered', segmentId }, queue)
  await testPrisma.automationRun.updateMany({ where: { automationId: a.id }, data: { state: 'completed', finishedAt: new Date() } })
  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_entered', segmentId }, queue)
  expect(await runCount(a.id)).toBe(1)
})

test('reentry always runs again, but not while the previous run is still going', async () => {
  const a = await automation('segment_entered', 'always')
  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_entered', segmentId }, queue)
  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_entered', segmentId }, queue)
  expect(await runCount(a.id)).toBe(1)

  await testPrisma.automationRun.updateMany({ where: { automationId: a.id }, data: { state: 'completed', finishedAt: new Date() } })
  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_entered', segmentId }, queue)
  const runs = await testPrisma.automationRun.findMany({ where: { automationId: a.id }, orderBy: { sequence: 'asc' } })
  expect(runs.map((r) => r.sequence)).toEqual([0, 1])
})

test('a draft automation starts nothing', async () => {
  const a = await automation('segment_entered', 'once', false)
  await startRuns(f.orgId, f.contactIds[0], { type: 'segment_entered', segmentId }, queue)
  expect(await runCount(a.id)).toBe(0)
})

test('a segment trigger survives a round trip through the stored columns', async () => {
  const a = await automation('segment_exited')
  const stored = await testPrisma.automation.findUniqueOrThrow({ where: { id: a.id } })
  expect(stored).toMatchObject({ triggerType: 'segment_exited', triggerSegmentId: segmentId, triggerListId: null, triggerEvent: null })
})

test('activating turns tracking on for the trigger segment', async () => {
  expect((await testPrisma.segment.findUniqueOrThrow({ where: { id: segmentId } })).tracked).toBe(true)
  await testPrisma.segment.update({ where: { id: segmentId }, data: { tracked: false } })

  await automation('segment_entered')

  expect(await testPrisma.segment.findUniqueOrThrow({ where: { id: segmentId } })).toMatchObject({ tracked: true, seededAt: null })
})

// Activating into an untracked segment would produce an automation that can never start a run.
test('activation is refused, and the automation left alone, when the cap is already full', async () => {
  await testPrisma.segment.update({ where: { id: segmentId }, data: { tracked: false } })
  await testPrisma.segment.createMany({
    data: Array.from({ length: MAX_TRACKED_SEGMENTS }, (_, i) => ({ organizationId: f.orgId, name: `Full ${i}`, slug: `full-${i}`, filter: proOnly, tracked: true })),
  })
  const draft = await automation('segment_entered', 'once', false)

  await expect(activateAutomation(f.orgId, draft.id, { queue })).rejects.toMatchObject({ code: 'too_many_tracked' })

  expect(await testPrisma.automation.findUniqueOrThrow({ where: { id: draft.id } })).toMatchObject({ state: 'draft' })
  expect((await testPrisma.segment.findUniqueOrThrow({ where: { id: segmentId } })).tracked).toBe(false)
})

test('activating an automation with no segment trigger tracks nothing', async () => {
  await testPrisma.segment.update({ where: { id: segmentId }, data: { tracked: false } })
  const a = await createAutomation(f.orgId, f.userId, { name: 'By list', trigger: { type: 'list_subscribed', listId: f.listId }, steps: [sendStep()], reentry: 'once' })

  await activateAutomation(f.orgId, a.id, { queue })

  expect((await testPrisma.segment.findUniqueOrThrow({ where: { id: segmentId } })).tracked).toBe(false)
})
