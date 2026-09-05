import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { createAutomationFixture, sendStep } from '../helpers/automation'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { createEndpoint } from '@/lib/webhooks/endpoints'
import { applySesEvent } from '@/lib/ses/events'
import { createMessage } from '@/lib/email/send'
import { activateAutomation, createAutomation } from '@/lib/automations/automations'
import { executeRun } from '@/lib/automations/runs'
import { recordEvent } from '@/lib/events/events'

let queue: MemoryQueue

beforeEach(async () => {
  await resetDatabase()
  queue = new MemoryQueue()
  setQueue(queue)
})
afterEach(() => setQueue(null))

test('a bounce processed from SES produces a message.bounce delivery', async () => {
  const f = await createCampaignFixture({ contacts: 1, slug: 'emit-a' })
  await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['message.bounce'] })
  const message = await createMessage(
    f.orgId,
    { to: ['c0@x.io'], from: 'hello@acme.io', subject: 'Hi', html: '<p>Hi</p>' },
    { queue: null },
  )

  await applySesEvent(f.orgId, {
    type: 'bounce',
    ravnMessageId: message.id,
    sesMessageId: 'ses-1',
    occurredAt: new Date(),
    recipients: ['c0@x.io'],
    bounceType: 'Permanent',
    payload: { note: 'test' },
  })

  const rows = await testPrisma.webhookDelivery.findMany({ where: { organizationId: f.orgId } })
  expect(rows).toHaveLength(1)
  expect(rows[0].eventType).toBe('message.bounce')
  const data = (rows[0].payload as { data: { message: { id: string } } }).data
  expect(data.message.id).toBe(message.id)
})

test('an organization without a matching endpoint records nothing', async () => {
  const f = await createCampaignFixture({ contacts: 1, slug: 'emit-b' })
  await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['message.open'] })
  const message = await createMessage(f.orgId, { to: ['c0@x.io'], from: 'hello@acme.io', subject: 'Hi', html: '<p>Hi</p>' }, { queue: null })
  await applySesEvent(f.orgId, { type: 'bounce', ravnMessageId: message.id, sesMessageId: 'ses-2', occurredAt: new Date(), recipients: ['c0@x.io'], bounceType: 'Permanent', payload: {} })
  expect(await testPrisma.webhookDelivery.count()).toBe(0)
})

test('an automation run reaching a terminal state produces an automation.run.completed delivery', async () => {
  const f = await createAutomationFixture({ contacts: 1, slug: 'emit-c' })
  await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['automation.run.completed'] })
  const automation = await createAutomation(f.orgId, f.userId, { name: 'Series', trigger: { type: 'event', name: 'order.created' }, steps: [sendStep()], reentry: 'once' })
  await activateAutomation(f.orgId, automation.id, { queue })

  await recordEvent(f.orgId, { email: 'c0@x.io', name: 'order.created', properties: { total: 42 } }, { queue })
  const run = await testPrisma.automationRun.findFirstOrThrow({ where: { automationId: automation.id } })
  await executeRun(run.id, { queue })

  expect((await testPrisma.automationRun.findUniqueOrThrow({ where: { id: run.id } })).state).toBe('completed')
  const rows = await testPrisma.webhookDelivery.findMany({ where: { organizationId: f.orgId } })
  expect(rows).toHaveLength(1)
  expect(rows[0].eventType).toBe('automation.run.completed')
  const data = (rows[0].payload as { data: { id: string; state: string } }).data
  expect(data.id).toBe(run.id)
  expect(data.state).toBe('completed')
})
