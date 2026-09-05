import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createAutomationFixture, sendStep, waitStep } from '../helpers/automation'
import { createApiKey } from '@/lib/auth/api-keys'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { activateAutomation, createAutomation } from '@/lib/automations/automations'
import { recordEvent } from '@/lib/events/events'
import { GET as listAutomations } from '@/app/api/v1/automations/route'
import { GET as getAutomation } from '@/app/api/v1/automations/[id]/route'
import { GET as listRuns } from '@/app/api/v1/automations/[id]/runs/route'
import { GET as getContact } from '@/app/api/v1/contacts/[id]/route'

let f: Awaited<ReturnType<typeof createAutomationFixture>>
let token: string
let queue: MemoryQueue
const get = (path: string, auth = `Bearer ${token}`) => new Request(`http://localhost${path}`, { headers: { authorization: auth } })
const p = (params: Record<string, string>) => ({ params: Promise.resolve(params) })

beforeEach(async () => {
  await resetDatabase()
  f = await createAutomationFixture({ contacts: 2 })
  token = (await createApiKey(f.orgId, 'test', ['read'])).token
  queue = new MemoryQueue()
  setQueue(queue)
})
afterEach(() => setQueue(null))

test('lists automations with run counts, reads one with steps, lists its runs, and shows events and runs on the contact', async () => {
  const a = await createAutomation(f.orgId, f.userId, { name: 'Receipt', trigger: { type: 'event', name: 'order.created' }, steps: [sendStep(), waitStep(60)], reentry: 'once' })
  await activateAutomation(f.orgId, a.id, { queue })
  const draft = await createAutomation(f.orgId, f.userId, { name: 'Draft', trigger: { type: 'list_subscribed', listId: f.listId }, steps: [], reentry: 'always' })
  await recordEvent(f.orgId, { email: 'c0@x.io', name: 'order.created', properties: { total: 5 } }, { queue })
  await recordEvent(f.orgId, { email: 'c1@x.io', name: 'order.created', properties: {} }, { queue })
  const runs = await testPrisma.automationRun.findMany({ where: { automationId: a.id } })
  await testPrisma.automationRun.update({ where: { id: runs[0].id }, data: { state: 'completed', stepIndex: 2, finishedAt: new Date() } })

  const list = await (await listAutomations(get('/api/v1/automations'))).json()
  expect(list.data.map((x: { id: string }) => x.id)).toEqual([draft.id, a.id])
  expect(list.data[1]).toMatchObject({ name: 'Receipt', state: 'active', trigger: { type: 'event', name: 'order.created' }, reentry: 'once', stepCount: 2, runs: { running: 1, completed: 1, stopped: 0, failed: 0 } })
  expect(list.data[1].steps).toBeUndefined()
  expect(list.data[0]).toMatchObject({ trigger: { type: 'list_subscribed', listId: f.listId }, stepCount: 0, runs: { running: 0, completed: 0, stopped: 0, failed: 0 } })

  const detail = await getAutomation(get(`/api/v1/automations/${a.id}`), p({ id: a.id }))
  expect(detail.status).toBe(200)
  const body = await detail.json()
  expect(body.steps).toHaveLength(2)
  expect(body.steps[1]).toEqual({ type: 'wait', seconds: 60 })
  expect((await getAutomation(get('/api/v1/automations/missing'), p({ id: 'missing' }))).status).toBe(404)

  const allRuns = await (await listRuns(get(`/api/v1/automations/${a.id}/runs`), p({ id: a.id }))).json()
  expect(allRuns.data).toHaveLength(2)
  expect(allRuns.data[0]).toMatchObject({ automationId: a.id, automationName: 'Receipt', stepCount: 2 })
  expect(allRuns.data.map((r: { email: string }) => r.email).sort()).toEqual(['c0@x.io', 'c1@x.io'])
  const completed = await (await listRuns(get(`/api/v1/automations/${a.id}/runs?state=completed`), p({ id: a.id }))).json()
  expect(completed.data.map((r: { id: string }) => r.id)).toEqual([runs[0].id])
  expect((await listRuns(get('/api/v1/automations/missing/runs'), p({ id: 'missing' }))).status).toBe(404)

  const contact = await (await getContact(get(`/api/v1/contacts/${f.contactIds[0]}`), p({ id: f.contactIds[0] }))).json()
  expect(contact.events).toHaveLength(1)
  expect(contact.events[0]).toMatchObject({ name: 'order.created', properties: { total: 5 } })
  expect(contact.runs).toHaveLength(1)
  expect(contact.runs[0]).toMatchObject({ automationName: 'Receipt' })

  const other = await createAutomationFixture({ slug: 'other' })
  const otherToken = (await createApiKey(other.orgId, 'k', ['read'])).token
  expect((await getAutomation(get(`/api/v1/automations/${a.id}`, `Bearer ${otherToken}`), p({ id: a.id }))).status).toBe(404)
  expect((await listRuns(get(`/api/v1/automations/${a.id}/runs`, `Bearer ${otherToken}`), p({ id: a.id }))).status).toBe(404)
})
