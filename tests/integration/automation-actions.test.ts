import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createAutomationFixture, sendStep } from '../helpers/automation'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { activateAutomation, createAutomation, EMPTY_RUN_COUNTS, updateAutomation } from '@/lib/automations/automations'
import { executeRun, WEBHOOK_STEP_ATTEMPTS } from '@/lib/automations/runs'
import type { Step } from '@/lib/automations/schemas'
import { automationView } from '@/lib/api/views'
import { recordEvent } from '@/lib/events/events'
import { unsubscribeFromList } from '@/lib/contacts/memberships'
import { verifySignature } from '@/lib/webhooks/signature'

let f: Awaited<ReturnType<typeof createAutomationFixture>>
let queue: MemoryQueue
let vipListId = ''
const run = (id: string) => testPrisma.automationRun.findUniqueOrThrow({ where: { id } })
const membership = (contactId: string, listId: string) => testPrisma.listMembership.findUnique({ where: { contactId_listId: { contactId, listId } } })

beforeEach(async () => {
  await resetDatabase()
  f = await createAutomationFixture({ contacts: 1 })
  vipListId = (await testPrisma.list.create({ data: { organizationId: f.orgId, name: 'VIP', slug: 'vip' } })).id
  queue = new MemoryQueue()
  setQueue(queue)
})
afterEach(() => setQueue(null))

async function startRun(steps: Step[], trigger: { type: 'event'; name: string } | { type: 'list_subscribed'; listId: string } = { type: 'event', name: 'order.created' }) {
  const a = await createAutomation(f.orgId, f.userId, { name: 'Actions', trigger, steps, reentry: 'once' })
  await activateAutomation(f.orgId, a.id, { queue })
  if (trigger.type === 'event') {
    await recordEvent(f.orgId, { email: 'c0@x.io', name: 'order.created', properties: { total: 42 } }, { queue })
  } else {
    await testPrisma.automationRun.create({ data: { organizationId: f.orgId, automationId: a.id, contactId: f.contactIds[0], stepsSnapshot: steps } })
  }
  return (await testPrisma.automationRun.findFirstOrThrow({ where: { automationId: a.id } })).id
}

function fakeFetch(statuses: Array<number | Error>) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const next = statuses[Math.min(calls.length - 1, statuses.length - 1)]
    if (next instanceof Error) throw next
    return new Response('ok', { status: next })
  }) as unknown as typeof globalThis.fetch
  return { fn, calls }
}

test('add_to_list subscribes the contact and starts automations listening on that list', async () => {
  const listener = await createAutomation(f.orgId, f.userId, { name: 'VIP welcome', trigger: { type: 'list_subscribed', listId: vipListId }, steps: [sendStep()], reentry: 'once' })
  await activateAutomation(f.orgId, listener.id, { queue })
  const runId = await startRun([{ type: 'add_to_list', listId: vipListId }])
  await executeRun(runId, { queue })

  expect(await run(runId)).toMatchObject({ state: 'completed', path: [1] })
  expect((await membership(f.contactIds[0], vipListId))?.status).toBe('subscribed')
  expect(await testPrisma.automationRun.count({ where: { automationId: listener.id } })).toBe(1)
})

test('add_to_list does not resubscribe a contact who unsubscribed from the list', async () => {
  await testPrisma.listMembership.create({ data: { organizationId: f.orgId, contactId: f.contactIds[0], listId: vipListId } })
  await unsubscribeFromList(f.orgId, f.contactIds[0], vipListId)
  const runId = await startRun([{ type: 'add_to_list', listId: vipListId }])
  await executeRun(runId, { queue })

  expect((await run(runId)).state).toBe('completed')
  expect((await membership(f.contactIds[0], vipListId))?.status).toBe('unsubscribed')
})

test('remove_from_list unsubscribes the contact and carries on', async () => {
  await testPrisma.listMembership.create({ data: { organizationId: f.orgId, contactId: f.contactIds[0], listId: vipListId } })
  const runId = await startRun([{ type: 'remove_from_list', listId: vipListId }, sendStep({ subject: 'After' })])
  await executeRun(runId, { queue })

  expect(await run(runId)).toMatchObject({ state: 'completed', path: [1, 2] })
  expect((await membership(f.contactIds[0], vipListId))?.status).toBe('unsubscribed')
  expect(await testPrisma.message.count({ where: { automationRunId: runId } })).toBe(1)
})

test('removing the contact from the trigger list stops the run before the next send', async () => {
  const runId = await startRun([{ type: 'remove_from_list', listId: f.listId }, sendStep()], { type: 'list_subscribed', listId: f.listId })
  await executeRun(runId, { queue })

  expect(await run(runId)).toMatchObject({ state: 'stopped', stopReason: 'unsubscribed' })
  expect(await testPrisma.message.count({ where: { automationRunId: runId } })).toBe(0)
})

test('a list step must reference a list of the organization, and one that disappears fails the run', async () => {
  const input = (listId: string) => ({ name: 'Bad', trigger: { type: 'event' as const, name: 'order.created' }, steps: [{ type: 'add_to_list' as const, listId }], reentry: 'once' as const })
  await expect(createAutomation(f.orgId, f.userId, input('missing'))).rejects.toMatchObject({ code: 'list_not_found' })
  const other = await createAutomationFixture({ slug: 'other' })
  await expect(createAutomation(f.orgId, f.userId, input(other.listId))).rejects.toMatchObject({ code: 'list_not_found' })
  const draft = await createAutomation(f.orgId, f.userId, input(vipListId))
  await expect(updateAutomation(f.orgId, draft.id, input('missing'))).rejects.toMatchObject({ code: 'list_not_found' })

  // Lists cannot be deleted today, so a snapshot naming an unknown list stands in for one that was.
  const runId = await startRun([{ type: 'add_to_list', listId: vipListId }])
  await testPrisma.automationRun.update({ where: { id: runId }, data: { stepsSnapshot: [{ type: 'add_to_list', listId: 'gone' }] } })
  await executeRun(runId, { queue })
  expect(await run(runId)).toMatchObject({ state: 'failed', error: expect.stringContaining('list_not_found') })
})

test('an automation with only list or webhook steps can be activated', async () => {
  const a = await createAutomation(f.orgId, f.userId, { name: 'Tagger', trigger: { type: 'event', name: 'order.created' }, steps: [{ type: 'add_to_list', listId: vipListId }], reentry: 'once' })
  expect((await activateAutomation(f.orgId, a.id, { queue })).state).toBe('active')
})

test('webhook posts the contact, run and event, signed when the step has a secret', async () => {
  const secret = 'a-very-long-signing-secret'
  const runId = await startRun([{ type: 'webhook', url: 'https://hooks.example.com/in', secret }])
  const http = fakeFetch([200])
  await executeRun(runId, { queue, fetch: http.fn })

  expect(await run(runId)).toMatchObject({ state: 'completed', path: [1] })
  expect(http.calls).toHaveLength(1)
  const { url, init } = http.calls[0]
  expect(url).toBe('https://hooks.example.com/in')
  const headers = init.headers as Record<string, string>
  expect(headers['ravn-event']).toBe('automation.webhook')
  expect(headers['ravn-delivery']).toBe(`${runId}:0`)
  expect(verifySignature(secret, init.body as string, headers['ravn-signature'])).toBe(true)
  const body = JSON.parse(init.body as string)
  expect(body).toMatchObject({
    id: `${runId}:0`,
    type: 'automation.webhook',
    data: {
      run: { id: runId, stepIndex: 0 },
      contact: { id: f.contactIds[0], email: 'c0@x.io', firstName: 'First0', attributes: { n: 0 } },
      event: { name: 'order.created', properties: { total: 42 } },
    },
  })
})

test('an unsigned webhook carries no signature header', async () => {
  const runId = await startRun([{ type: 'webhook', url: 'https://hooks.example.com/in' }])
  const http = fakeFetch([202])
  await executeRun(runId, { queue, fetch: http.fn })
  expect((await run(runId)).state).toBe('completed')
  expect((http.calls[0].init.headers as Record<string, string>)['ravn-signature']).toBeUndefined()
})

test('a failing webhook throws for the queue to retry, then fails the run on the last attempt', async () => {
  const runId = await startRun([{ type: 'webhook', url: 'https://hooks.example.com/in' }, sendStep()])
  const http = fakeFetch([500, new Error('connect ECONNREFUSED'), 503, 500])
  await testPrisma.automationRun.update({ where: { id: runId }, data: { nextAt: new Date(Date.now() - 3_600_000) } })

  for (let retryCount = 0; retryCount < WEBHOOK_STEP_ATTEMPTS - 1; retryCount++) {
    await expect(executeRun(runId, { queue, fetch: http.fn }, { retryCount, retryLimit: 5 })).rejects.toThrow()
    const r = await run(runId)
    expect(r).toMatchObject({ state: 'running', stepIndex: 0 })
    expect(Date.now() - r.nextAt!.getTime()).toBeLessThan(60_000)
  }
  await executeRun(runId, { queue, fetch: http.fn }, { retryCount: WEBHOOK_STEP_ATTEMPTS - 1, retryLimit: 5 })

  expect(http.calls).toHaveLength(WEBHOOK_STEP_ATTEMPTS)
  expect(await run(runId)).toMatchObject({ state: 'failed', error: 'webhook_failed: status 500' })
  expect(await testPrisma.message.count({ where: { automationRunId: runId } })).toBe(0)
})

test('a job with no retries left fails the run on its first webhook failure', async () => {
  const runId = await startRun([{ type: 'webhook', url: 'https://hooks.example.com/in' }])
  await executeRun(runId, { queue, fetch: fakeFetch([302]).fn })
  expect(await run(runId)).toMatchObject({ state: 'failed', error: 'webhook_failed: status 302' })
})

test('a retry after the webhook succeeded does not post again', async () => {
  const runId = await startRun([{ type: 'webhook', url: 'https://hooks.example.com/in' }, sendStep()])
  const http = fakeFetch([200])
  await executeRun(runId, { queue, fetch: http.fn })
  await executeRun(runId, { queue, fetch: http.fn }, { retryCount: 1, retryLimit: 5 })
  expect(http.calls).toHaveLength(1)
})

test('the API says whether a webhook step is signed without returning its secret', async () => {
  const steps: Step[] = [{ type: 'webhook', url: 'https://hooks.example.com/in', secret: 'a-very-long-signing-secret' }, { type: 'webhook', url: 'https://hooks.example.com/b' }]
  const a = await createAutomation(f.orgId, f.userId, { name: 'Hook', trigger: { type: 'event', name: 'order.created' }, steps, reentry: 'once' })
  expect(automationView(a, EMPTY_RUN_COUNTS, { steps: true }).steps).toEqual([
    { type: 'webhook', url: 'https://hooks.example.com/in', signed: true },
    { type: 'webhook', url: 'https://hooks.example.com/b', signed: false },
  ])
})
