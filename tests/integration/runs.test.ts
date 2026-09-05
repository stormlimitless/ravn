import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createAutomationFixture, sendStep, waitStep } from '../helpers/automation'
import { FakeSesSender } from '../helpers/fake-ses'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { activateAutomation, createAutomation, pauseAutomation, updateAutomation } from '@/lib/automations/automations'
import { executeRun, listRuns, resumeStalledRuns } from '@/lib/automations/runs'
import { recordEvent } from '@/lib/events/events'
import { subscribeToList, unsubscribeFromList } from '@/lib/contacts/memberships'
import { upsertContact } from '@/lib/contacts/contacts'
import { addSuppression } from '@/lib/email/suppression'
import { handleAutomationStep } from '@/worker/handlers/automation-step'
import { handleEmailSend } from '@/worker/handlers/email-send'

let f: Awaited<ReturnType<typeof createAutomationFixture>>
let queue: MemoryQueue
const stepJobs = () => queue.jobs.filter((j) => j.name === 'automation.step')
const run = (id: string) => testPrisma.automationRun.findUniqueOrThrow({ where: { id } })

beforeEach(async () => {
  await resetDatabase()
  f = await createAutomationFixture({ contacts: 2 })
  queue = new MemoryQueue()
  setQueue(queue)
})
afterEach(() => setQueue(null))

async function automation(trigger: { type: 'event'; name: string } | { type: 'list_subscribed'; listId: string }, steps = [sendStep(), waitStep(120), sendStep({ subject: 'Day two' })]) {
  const a = await createAutomation(f.orgId, f.userId, { name: 'Series', trigger, steps, reentry: 'once' })
  return activateAutomation(f.orgId, a.id, { queue })
}

async function startByEvent(email = 'c0@x.io') {
  await recordEvent(f.orgId, { email, name: 'order.created', properties: { total: 42 } }, { queue })
  const created = await testPrisma.automationRun.findFirstOrThrow({ where: { contact: { email } } })
  queue.jobs = []
  return created.id
}

test('send, wait, send: messages carry the run link and the wait schedules exactly one delayed job', async () => {
  const a = await automation({ type: 'event', name: 'order.created' })
  const runId = await startByEvent()
  await handleAutomationStep({ runId }, { queue })

  let messages = await testPrisma.message.findMany({ where: { automationRunId: runId } })
  expect(messages).toHaveLength(1)
  expect(messages[0]).toMatchObject({ subject: 'Hi First0', tags: ['automation', a.id], idempotencyKey: `automation:${runId}:0`, contactId: f.contactIds[0], headers: null })
  expect(messages[0].html).toContain('42')
  expect(messages[0].html).not.toContain('unsubscribe')
  expect(queue.jobs.filter((j) => j.name === 'email.send')).toHaveLength(1)

  let r = await run(runId)
  expect(r).toMatchObject({ state: 'running', stepIndex: 2 })
  expect(r.nextAt!.getTime() - Date.now()).toBeGreaterThan(100_000)
  expect(stepJobs()).toHaveLength(1)
  expect(stepJobs()[0].options).toMatchObject({ startAfter: r.nextAt, singletonKey: `${runId}:2` })

  await executeRun(runId, { queue })
  expect(await testPrisma.message.count({ where: { automationRunId: runId } })).toBe(1)

  await testPrisma.automationRun.update({ where: { id: runId }, data: { nextAt: new Date(Date.now() - 1000) } })
  await executeRun(runId, { queue })
  messages = await testPrisma.message.findMany({ where: { automationRunId: runId }, orderBy: { createdAt: 'asc' } })
  expect(messages.map((m) => m.subject)).toEqual(['Hi First0', 'Day two'])
  r = await run(runId)
  expect(r).toMatchObject({ state: 'completed', stepIndex: 3 })
  expect(r.finishedAt).not.toBeNull()

  const ses = new FakeSesSender()
  for (const m of messages) await handleEmailSend({ messageId: m.id }, { getSender: async () => ({ sender: ses, configurationSetName: null }) })
  expect(ses.calls).toHaveLength(2)
})

test('a retried job after the message was created does not send twice', async () => {
  await automation({ type: 'event', name: 'order.created' }, [sendStep()])
  const runId = await startByEvent()
  await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['c0@x.io'], from: 'news@acme.io', subject: 'already', html: 'h', text: 't', idempotencyKey: `automation:${runId}:0`, automationRunId: runId, contactId: f.contactIds[0] } })
  await executeRun(runId, { queue })
  expect(await testPrisma.message.count({ where: { automationRunId: runId } })).toBe(1)
  expect((await run(runId)).state).toBe('completed')
})

test('list-triggered runs carry unsubscribe headers and stop when the contact leaves the list', async () => {
  await automation({ type: 'list_subscribed', listId: f.listId })
  const { contact } = await upsertContact(f.orgId, { email: 'new@x.io', firstName: 'New' })
  await subscribeToList(f.orgId, contact.id, f.listId)
  const created = await testPrisma.automationRun.findFirstOrThrow({ where: { contactId: contact.id } })
  await executeRun(created.id, { queue })
  const message = await testPrisma.message.findFirstOrThrow({ where: { automationRunId: created.id } })
  expect((message.headers as Record<string, string>)['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
  expect(message.html).toContain('http://localhost:3000/u/')
  expect((await run(created.id)).stepIndex).toBe(2)

  await unsubscribeFromList(f.orgId, contact.id, f.listId)
  await testPrisma.automationRun.update({ where: { id: created.id }, data: { nextAt: new Date(Date.now() - 1000) } })
  await executeRun(created.id, { queue })
  expect(await run(created.id)).toMatchObject({ state: 'stopped', stopReason: 'unsubscribed', stepIndex: 2 })
  expect(await testPrisma.message.count({ where: { automationRunId: created.id } })).toBe(1)
})

test('contact status rules: bounced stops everything, unsubscribed stops list runs but not event runs', async () => {
  await automation({ type: 'event', name: 'order.created' }, [sendStep()])
  await testPrisma.contact.update({ where: { id: f.contactIds[0] }, data: { status: 'unsubscribed' } })
  const eventRun = await startByEvent('c0@x.io')
  await executeRun(eventRun, { queue })
  expect((await run(eventRun)).state).toBe('completed')

  const byList = await createAutomation(f.orgId, f.userId, { name: 'L', trigger: { type: 'list_subscribed', listId: f.listId }, steps: [sendStep()], reentry: 'once' })
  await activateAutomation(f.orgId, byList.id, { queue })
  const listRun = await testPrisma.automationRun.create({ data: { organizationId: f.orgId, automationId: byList.id, contactId: f.contactIds[1], stepsSnapshot: [sendStep()], nextAt: new Date() } })
  await testPrisma.contact.update({ where: { id: f.contactIds[1] }, data: { status: 'bounced' } })
  await executeRun(listRun.id, { queue })
  expect(await run(listRun.id)).toMatchObject({ state: 'stopped', stopReason: 'contact_undeliverable' })
  expect(await testPrisma.message.count({ where: { automationRunId: listRun.id } })).toBe(0)
})

test('paused automations leave runs untouched; edits after a pause do not change running runs', async () => {
  const a = await automation({ type: 'event', name: 'order.created' })
  const runId = await startByEvent()
  await pauseAutomation(f.orgId, a.id)
  await executeRun(runId, { queue })
  expect(await run(runId)).toMatchObject({ state: 'running', stepIndex: 0 })
  expect(await testPrisma.message.count()).toBe(0)

  await updateAutomation(f.orgId, a.id, { name: 'Series', trigger: { type: 'event', name: 'order.created' }, steps: [sendStep({ subject: 'Changed' })], reentry: 'once' })
  await activateAutomation(f.orgId, a.id, { queue })
  expect(stepJobs().map((j) => (j.data as { runId: string }).runId)).toEqual([runId])
  await executeRun(runId, { queue })
  const messages = await testPrisma.message.findMany({ where: { automationRunId: runId }, orderBy: { createdAt: 'asc' } })
  expect(messages.map((m) => m.subject)).toEqual(['Hi First0'])
  expect((await run(runId)).stepIndex).toBe(2)
})

test('send failures fail the run with the error', async () => {
  await automation({ type: 'event', name: 'order.created' }, [sendStep(), sendStep({ subject: 'never' })])
  const runId = await startByEvent()
  await addSuppression(f.orgId, 'c0@x.io', 'manual')
  await executeRun(runId, { queue })
  const r = await run(runId)
  expect(r.state).toBe('failed')
  expect(r.error).toMatch(/^recipient_suppressed:/)
  expect(await testPrisma.message.count({ where: { automationRunId: runId } })).toBe(0)

  const other = await startByEvent('c1@x.io')
  await testPrisma.sendingIdentity.updateMany({ where: { organizationId: f.orgId }, data: { status: 'pending' } })
  await executeRun(other, { queue })
  expect((await run(other)).error).toMatch(/^no_sending_identity:/)
})

test('resumeStalledRuns re-enqueues due runs of active automations only, and listRuns filters', async () => {
  const active = await automation({ type: 'event', name: 'order.created' })
  const paused = await createAutomation(f.orgId, f.userId, { name: 'P', trigger: { type: 'event', name: 'x' }, steps: [sendStep()], reentry: 'once' })
  await activateAutomation(f.orgId, paused.id, { queue })
  await pauseAutomation(f.orgId, paused.id)
  const mk = (automationId: string, contactId: string, nextAt: Date, state: 'running' | 'completed' = 'running') =>
    testPrisma.automationRun.create({ data: { organizationId: f.orgId, automationId, contactId, stepsSnapshot: [sendStep()], stepIndex: 1, nextAt, state } })
  const stalled = await mk(active.id, f.contactIds[0], new Date(Date.now() - 10 * 60_000))
  await mk(active.id, f.contactIds[1], new Date(Date.now() - 60_000))
  await mk(paused.id, f.contactIds[0], new Date(Date.now() - 10 * 60_000))
  const done = await mk(paused.id, f.contactIds[1], new Date(Date.now() - 10 * 60_000), 'completed')
  queue.jobs = []
  expect(await resumeStalledRuns(f.orgId, queue)).toBe(1)
  expect(stepJobs()).toHaveLength(1)
  expect(stepJobs()[0].data).toEqual({ runId: stalled.id })
  expect(stepJobs()[0].options?.singletonKey).toBe(`${stalled.id}:1:resume:${stalled.nextAt!.toISOString()}`)

  const all = await listRuns(f.orgId, {})
  expect(all.items).toHaveLength(4)
  expect(all.items[0].contact.email).toMatch(/@x\.io$/)
  expect(all.items[0].automation.name).toBeDefined()
  expect((await listRuns(f.orgId, { state: 'completed' })).items.map((r) => r.id)).toEqual([done.id])
  expect((await listRuns(f.orgId, { automationId: paused.id })).items).toHaveLength(2)
  expect((await listRuns(f.orgId, { contactId: f.contactIds[0] })).items).toHaveLength(2)
  const page = await listRuns(f.orgId, { limit: 3 })
  expect((await listRuns(f.orgId, { limit: 3, cursor: page.nextCursor! })).items).toHaveLength(1)
  const foreign = await createAutomationFixture({ slug: 'other' })
  expect((await listRuns(foreign.orgId, {})).items).toEqual([])
})
