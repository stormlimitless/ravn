import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createAutomationFixture, sendStep, waitStep } from '../helpers/automation'
import { MemoryQueue } from '@/lib/queue/memory'
import { createTemplate } from '@/lib/email/templates'
import { activateAutomation, archiveAutomation, createAutomation, getAutomation, getRunCounts, listAutomations, pauseAutomation, RESUME_PAGE_SIZE, updateAutomation } from '@/lib/automations/automations'

let f: Awaited<ReturnType<typeof createAutomationFixture>>
let queue: MemoryQueue
const input = () => ({ name: 'Welcome', trigger: { type: 'list_subscribed' as const, listId: f.listId }, steps: [sendStep(), waitStep(120), sendStep({ subject: 'Day two' })], reentry: 'once' as const })

beforeEach(async () => {
  await resetDatabase()
  f = await createAutomationFixture({ contacts: 2 })
  queue = new MemoryQueue()
})

test('create, update and list drafts with reference checks', async () => {
  const a = await createAutomation(f.orgId, f.userId, input())
  expect(a).toMatchObject({ state: 'draft', triggerType: 'list_subscribed', triggerListId: f.listId, triggerEvent: null, reentry: 'once' })
  expect((a.steps as Array<{ type: string }>).map((s) => s.type)).toEqual(['send', 'wait', 'send'])
  const updated = await updateAutomation(f.orgId, a.id, { ...input(), name: 'Welcome 2', trigger: { type: 'event', name: 'order.created' }, reentry: 'always' })
  expect(updated).toMatchObject({ name: 'Welcome 2', triggerType: 'event', triggerEvent: 'order.created', triggerListId: null, reentry: 'always' })
  await expect(createAutomation(f.orgId, f.userId, { ...input(), trigger: { type: 'list_subscribed', listId: 'nope' } })).rejects.toMatchObject({ code: 'list_not_found' })
  await expect(createAutomation(f.orgId, f.userId, { ...input(), steps: [sendStep({ html: null, templateId: 'nope' })] })).rejects.toMatchObject({ code: 'template_not_found' })
  await expect(updateAutomation(f.orgId, 'missing', input())).rejects.toMatchObject({ code: 'not_found' })
  expect((await listAutomations(f.orgId)).items.map((x) => x.id)).toEqual([a.id])
  const other = await createAutomationFixture({ slug: 'other' })
  expect(await getAutomation(other.orgId, a.id)).toBeNull()
  await expect(updateAutomation(other.orgId, a.id, input())).rejects.toMatchObject({ code: 'not_found' })
})

test('activation validates and flips to active; active automations cannot be edited', async () => {
  const noAction = await createAutomation(f.orgId, f.userId, { ...input(), steps: [waitStep()] })
  await expect(activateAutomation(f.orgId, noAction.id, { queue })).rejects.toMatchObject({ code: 'no_action_step' })
  const badFrom = await createAutomation(f.orgId, f.userId, { ...input(), steps: [sendStep({ from: 'x@other.io' })] })
  await expect(activateAutomation(f.orgId, badFrom.id, { queue })).rejects.toMatchObject({ code: 'invalid_from' })
  const badHtml = await createAutomation(f.orgId, f.userId, { ...input(), steps: [sendStep({ html: '{{#if}}' })] })
  await expect(activateAutomation(f.orgId, badHtml.id, { queue })).rejects.toMatchObject({ code: 'render_error' })
  const template = await createTemplate(f.orgId, { slug: 'promo', name: 'Promo', subject: 'ignored', html: '<p>{{contact.email}}</p>' })
  const good = await createAutomation(f.orgId, f.userId, { ...input(), steps: [sendStep({ html: null, templateId: template.id })] })
  const active = await activateAutomation(f.orgId, good.id, { queue })
  expect(active.state).toBe('active')
  expect(active.activatedAt).not.toBeNull()
  await expect(updateAutomation(f.orgId, good.id, input())).rejects.toMatchObject({ code: 'invalid_state' })
  await expect(activateAutomation(f.orgId, good.id, { queue })).rejects.toMatchObject({ code: 'invalid_state' })
  expect(queue.jobs).toEqual([])
})

test('pause, resume (re-enqueues due runs only) and archive (stops running runs)', async () => {
  const a = await createAutomation(f.orgId, f.userId, input())
  await activateAutomation(f.orgId, a.id, { queue })
  const paused = await pauseAutomation(f.orgId, a.id)
  expect(paused.state).toBe('paused')
  await expect(pauseAutomation(f.orgId, a.id)).rejects.toMatchObject({ code: 'invalid_state' })
  const edited = await updateAutomation(f.orgId, a.id, { ...input(), name: 'Edited while paused' })
  expect(edited.name).toBe('Edited while paused')

  const due = await testPrisma.automationRun.create({ data: { organizationId: f.orgId, automationId: a.id, contactId: f.contactIds[0], stepsSnapshot: input().steps, stepIndex: 1, nextAt: new Date(Date.now() - 60_000) } })
  await testPrisma.automationRun.create({ data: { organizationId: f.orgId, automationId: a.id, contactId: f.contactIds[1], stepsSnapshot: input().steps, stepIndex: 1, nextAt: new Date(Date.now() + 3_600_000) } })
  const resumed = await activateAutomation(f.orgId, a.id, { queue })
  expect(resumed.state).toBe('active')
  expect(resumed.activatedAt).toEqual(paused.activatedAt)
  expect(queue.jobs.map((j) => (j.data as { runId: string }).runId)).toEqual([due.id])
  expect(queue.jobs[0].options?.singletonKey).toBe(`${due.id}:1:resume:${due.nextAt!.toISOString()}`)

  expect(await getRunCounts(f.orgId, [a.id])).toEqual(new Map([[a.id, { running: 2, completed: 0, stopped: 0, failed: 0 }]]))
  const archived = await archiveAutomation(f.orgId, a.id)
  expect(archived.state).toBe('archived')
  const runs = await testPrisma.automationRun.findMany({ where: { automationId: a.id }, orderBy: { startedAt: 'asc' } })
  expect(runs.map((r) => r.state)).toEqual(['stopped', 'stopped'])
  expect(runs[0].stopReason).toBe('automation_archived')
  expect(runs.every((r) => r.finishedAt)).toBe(true)
  await expect(archiveAutomation(f.orgId, a.id)).rejects.toMatchObject({ code: 'invalid_state' })
  await expect(updateAutomation(f.orgId, a.id, input())).rejects.toMatchObject({ code: 'invalid_state' })
  expect((await getRunCounts(f.orgId, [a.id])).get(a.id)).toEqual({ running: 0, completed: 0, stopped: 2, failed: 0 })
})

test('archiving stops a large number of running runs in bounded pages', async () => {
  const a = await createAutomation(f.orgId, f.userId, input())
  const total = RESUME_PAGE_SIZE + 5
  await testPrisma.automationRun.createMany({
    data: Array.from({ length: total }, (_, i) => ({
      organizationId: f.orgId,
      automationId: a.id,
      contactId: f.contactIds[0],
      stepsSnapshot: input().steps,
      stepIndex: 0,
      sequence: i,
      state: 'running' as const,
      nextAt: new Date(),
    })),
  })

  const archived = await archiveAutomation(f.orgId, a.id)
  expect(archived.state).toBe('archived')
  const runs = await testPrisma.automationRun.findMany({ where: { automationId: a.id } })
  expect(runs).toHaveLength(total)
  expect(runs.every((r) => r.state === 'stopped' && r.stopReason === 'automation_archived' && r.finishedAt)).toBe(true)
})
