import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createAutomationFixture, sendStep } from '../helpers/automation'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { activateAutomation, createAutomation } from '@/lib/automations/automations'
import { startRuns } from '@/lib/automations/triggers'
import { recordEvent } from '@/lib/events/events'
import { upsertContact } from '@/lib/contacts/contacts'
import { resubscribeToList, subscribeToList, unsubscribeFromList } from '@/lib/contacts/memberships'
import { runImport, createImport, startImport } from '@/lib/contacts/csv-import'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

let f: Awaited<ReturnType<typeof createAutomationFixture>>
let queue: MemoryQueue
const runIds = () => queue.jobs.filter((j) => j.name === 'automation.step').map((j) => (j.data as { runId: string }).runId)

beforeEach(async () => {
  await resetDatabase()
  f = await createAutomationFixture({ contacts: 2 })
  queue = new MemoryQueue()
  setQueue(queue)
})
afterEach(() => setQueue(null))

async function activeAutomation(trigger: { type: 'event'; name: string } | { type: 'list_subscribed'; listId: string }, reentry: 'once' | 'always' = 'once') {
  const a = await createAutomation(f.orgId, f.userId, { name: 'A', trigger, steps: [sendStep()], reentry })
  return activateAutomation(f.orgId, a.id, { queue })
}

test('an event starts one run per matching active automation and none for other states or names', async () => {
  const a = await activeAutomation({ type: 'event', name: 'order.created' })
  const b = await activeAutomation({ type: 'event', name: 'order.created' })
  await createAutomation(f.orgId, f.userId, { name: 'draft', trigger: { type: 'event', name: 'order.created' }, steps: [sendStep()], reentry: 'once' })
  await activeAutomation({ type: 'event', name: 'other.event' })
  const { event } = await recordEvent(f.orgId, { email: 'c0@x.io', name: 'order.created', properties: { total: 1 } }, { queue })
  const runs = await testPrisma.automationRun.findMany({ where: { contactId: f.contactIds[0] }, orderBy: { automationId: 'asc' } })
  expect(runs.map((r) => r.automationId).sort()).toEqual([a.id, b.id].sort())
  expect(runs[0]).toMatchObject({ state: 'running', stepIndex: 0, sequence: 0, eventId: event.id })
  expect(runs[0].nextAt).not.toBeNull()
  expect(runs[0].stepsSnapshot).toEqual(a.steps)
  expect(runIds().sort()).toEqual(runs.map((r) => r.id).sort())
  expect(queue.jobs[0].options?.singletonKey).toBe(`${runIds()[0]}:0`)
  await recordEvent(f.orgId, { email: 'c0@x.io', name: 'order.created', properties: {}, idempotencyKey: 'k' }, { queue })
  await recordEvent(f.orgId, { email: 'c0@x.io', name: 'order.created', properties: {}, idempotencyKey: 'k' }, { queue })
  expect(await testPrisma.automationRun.count({ where: { contactId: f.contactIds[0] } })).toBe(2)
})

test('once runs at most once per contact; always runs again only after the previous run finished', async () => {
  const once = await activeAutomation({ type: 'event', name: 'login' }, 'once')
  const always = await activeAutomation({ type: 'event', name: 'login' }, 'always')
  const fire = async () => startRuns(f.orgId, f.contactIds[0], { type: 'event', name: 'login', eventId: (await recordEvent(f.orgId, { email: 'c0@x.io', name: 'noop', properties: {} }, { queue })).event.id }, queue)
  await fire()
  await fire()
  expect(await testPrisma.automationRun.count({ where: { automationId: once.id } })).toBe(1)
  expect(await testPrisma.automationRun.count({ where: { automationId: always.id } })).toBe(1)
  await testPrisma.automationRun.updateMany({ where: { automationId: always.id }, data: { state: 'completed', finishedAt: new Date() } })
  await fire()
  const alwaysRuns = await testPrisma.automationRun.findMany({ where: { automationId: always.id }, orderBy: { sequence: 'asc' } })
  expect(alwaysRuns.map((r) => r.sequence)).toEqual([0, 1])
  expect(await testPrisma.automationRun.count({ where: { automationId: once.id } })).toBe(1)
})

test('contact status gates triggers: bounced/complained never, unsubscribed only for events', async () => {
  const byEvent = await activeAutomation({ type: 'event', name: 'login' })
  const byList = await activeAutomation({ type: 'list_subscribed', listId: f.listId })
  const { contact: fresh } = await upsertContact(f.orgId, { email: 'fresh@x.io' })
  await testPrisma.contact.update({ where: { id: fresh.id }, data: { status: 'unsubscribed' } })
  await recordEvent(f.orgId, { email: 'fresh@x.io', name: 'login', properties: {} }, { queue })
  expect(await testPrisma.automationRun.count({ where: { automationId: byEvent.id, contactId: fresh.id } })).toBe(1)
  expect(await subscribeToList(f.orgId, fresh.id, f.listId)).toBe('previously_unsubscribed')
  expect(await testPrisma.automationRun.count({ where: { automationId: byList.id } })).toBe(0)
  await testPrisma.contact.update({ where: { id: f.contactIds[1] }, data: { status: 'bounced' } })
  await recordEvent(f.orgId, { email: 'c1@x.io', name: 'login', properties: {} }, { queue })
  expect(await testPrisma.automationRun.count({ where: { contactId: f.contactIds[1] } })).toBe(0)
})

test('list triggers fire on new memberships, dashboard resubscribes and imports, but not on already subscribed ones', async () => {
  const a = await activeAutomation({ type: 'list_subscribed', listId: f.listId })
  const { contact } = await upsertContact(f.orgId, { email: 'new@x.io' })
  expect(await subscribeToList(f.orgId, contact.id, f.listId)).toBe('subscribed')
  expect(await testPrisma.automationRun.count({ where: { automationId: a.id, contactId: contact.id } })).toBe(1)
  expect(runIds()).toHaveLength(1)
  expect(await subscribeToList(f.orgId, contact.id, f.listId)).toBe('already_subscribed')
  await resubscribeToList(f.orgId, contact.id, f.listId)
  expect(await testPrisma.automationRun.count({ where: { automationId: a.id, contactId: contact.id } })).toBe(1)

  await testPrisma.automation.update({ where: { id: a.id }, data: { reentry: 'always' } })
  await testPrisma.automationRun.updateMany({ where: { automationId: a.id }, data: { state: 'completed' } })
  await unsubscribeFromList(f.orgId, contact.id, f.listId)
  await resubscribeToList(f.orgId, contact.id, f.listId)
  expect(await testPrisma.automationRun.count({ where: { automationId: a.id, contactId: contact.id } })).toBe(2)

  const dir = await mkdtemp(path.join(tmpdir(), 'ravn-trigger-'))
  process.env.RAVN_DATA_DIR = dir
  try {
    const row = await createImport(f.orgId, f.userId, { name: 'x.csv', bytes: Buffer.from('email\nimported@x.io\n') })
    await startImport(f.orgId, row.id, { mapping: { email: 'email', attributes: {} }, listId: f.listId }, { queue })
    await runImport(row.id)
    const imported = await testPrisma.contact.findUniqueOrThrow({ where: { organizationId_email: { organizationId: f.orgId, email: 'imported@x.io' } } })
    expect(await testPrisma.automationRun.count({ where: { automationId: a.id, contactId: imported.id } })).toBe(1)
  } finally {
    delete process.env.RAVN_DATA_DIR
    await rm(dir, { recursive: true, force: true })
  }
})

test('triggers never cross organizations', async () => {
  await activeAutomation({ type: 'event', name: 'login' })
  const other = await createAutomationFixture({ slug: 'other', contacts: 1 })
  await recordEvent(other.orgId, { email: 'c0@x.io', name: 'login', properties: {} }, { queue })
  expect(await testPrisma.automationRun.count()).toBe(0)
})
