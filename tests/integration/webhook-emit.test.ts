import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { createAutomationFixture, sendStep } from '../helpers/automation'
import { FakeSesSender } from '../helpers/fake-ses'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { createEndpoint } from '@/lib/webhooks/endpoints'
import { applySesEvent } from '@/lib/ses/events'
import { createMessage } from '@/lib/email/send'
import { activateAutomation, createAutomation } from '@/lib/automations/automations'
import { executeRun } from '@/lib/automations/runs'
import { recordEvent } from '@/lib/events/events'
import { applyUnsubscribe, signUnsubscribeToken } from '@/lib/campaigns/unsubscribe'
import { createCampaign, scheduleCampaign } from '@/lib/campaigns/campaigns'
import { completeCampaignIfDone } from '@/lib/campaigns/expand'
import { handleCampaignSend } from '@/worker/handlers/campaign-send'
import { handleEmailSend } from '@/worker/handlers/email-send'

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

test('an unsubscribe applied against a sent message produces a message.unsubscribe delivery', async () => {
  const f = await createCampaignFixture({ contacts: 1, slug: 'emit-d' })
  await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['message.unsubscribe'] })
  const campaign = await testPrisma.campaign.create({ data: { organizationId: f.orgId, name: 'C', subject: 'S', from: 'hello@acme.io', listId: f.listId, html: 'h', state: 'sending', createdById: f.userId } })
  const message = await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['c0@x.io'], from: 'hello@acme.io', subject: 'S', html: 'h', text: 't', state: 'sent', campaignId: campaign.id, contactId: f.contactIds[0] } })
  const token = signUnsubscribeToken({ contactId: f.contactIds[0], listId: f.listId, campaignId: campaign.id })

  await applyUnsubscribe(token, 'list')

  const rows = await testPrisma.webhookDelivery.findMany({ where: { organizationId: f.orgId } })
  expect(rows).toHaveLength(1)
  expect(rows[0].eventType).toBe('message.unsubscribe')
  const data = (rows[0].payload as { data: { message: { id: string }; list: { id: string } } }).data
  expect(data.message.id).toBe(message.id)
  expect(data.list.id).toBe(f.listId)
})

test('a campaign that finishes sending produces a campaign.sent delivery', async () => {
  const f = await createCampaignFixture({ contacts: 1, slug: 'emit-e' })
  await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['campaign.sent'] })
  const campaign = await createCampaign(f.orgId, f.userId, { name: 'Launch', subject: 'Hi', from: 'news@acme.io', listId: f.listId, html: '<p>Hi</p>' })
  await scheduleCampaign(f.orgId, campaign.id, new Date(), { queue })
  queue.jobs = []
  await handleCampaignSend({ campaignId: campaign.id }, { queue })
  const message = await testPrisma.message.findFirstOrThrow({ where: { campaignId: campaign.id } })
  const ses = new FakeSesSender()
  await handleEmailSend({ messageId: message.id }, { getSender: async () => ({ sender: ses, configurationSetName: null }) })
  expect(await completeCampaignIfDone(campaign.id)).toBe(true)

  const rows = await testPrisma.webhookDelivery.findMany({ where: { organizationId: f.orgId } })
  expect(rows).toHaveLength(1)
  expect(rows[0].eventType).toBe('campaign.sent')
  const data = (rows[0].payload as { data: { id: string; state: string } }).data
  expect(data.id).toBe(campaign.id)
  expect(data.state).toBe('sent')
})

test('a run failed by an unparseable steps snapshot still produces an automation.run.failed delivery', async () => {
  const f = await createAutomationFixture({ contacts: 1, slug: 'emit-f' })
  await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['automation.run.failed'] })
  const automation = await createAutomation(f.orgId, f.userId, { name: 'Series', trigger: { type: 'event', name: 'order.created' }, steps: [sendStep()], reentry: 'once' })
  await activateAutomation(f.orgId, automation.id, { queue })
  const run = await testPrisma.automationRun.create({
    data: { organizationId: f.orgId, automationId: automation.id, contactId: f.contactIds[0], stepsSnapshot: [{ type: 'bogus' }], state: 'running' },
  })

  await executeRun(run.id, { queue })

  expect((await testPrisma.automationRun.findUniqueOrThrow({ where: { id: run.id } })).state).toBe('failed')
  const rows = await testPrisma.webhookDelivery.findMany({ where: { organizationId: f.orgId } })
  expect(rows).toHaveLength(1)
  expect(rows[0].eventType).toBe('automation.run.failed')
  const data = (rows[0].payload as { data: { id: string; error: string | null; stepCount: number } }).data
  expect(data.id).toBe(run.id)
  expect(data.error).toMatch(/^invalid_steps_snapshot:/)
  // An unparseable snapshot is still an array here, so the honest count is its length, not zero.
  expect(data.stepCount).toBe(1)
})

test('re-running an already completed run does not emit a second delivery', async () => {
  const f = await createAutomationFixture({ contacts: 1, slug: 'emit-g' })
  await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['automation.run.completed'] })
  const automation = await createAutomation(f.orgId, f.userId, { name: 'Series', trigger: { type: 'event', name: 'order.created' }, steps: [sendStep()], reentry: 'once' })
  await activateAutomation(f.orgId, automation.id, { queue })
  await recordEvent(f.orgId, { email: 'c0@x.io', name: 'order.created', properties: { total: 42 } }, { queue })
  const run = await testPrisma.automationRun.findFirstOrThrow({ where: { automationId: automation.id } })

  await executeRun(run.id, { queue })
  expect(await testPrisma.webhookDelivery.count()).toBe(1)

  await executeRun(run.id, { queue })
  expect(await testPrisma.webhookDelivery.count()).toBe(1)
})

// The test above only proves executeRun's early return, because the second call sees a completed run and
// stops before the emit guards. Two callers that both load the run while it is still running is what the
// `result.count > 0` guards exist for, and deleting them makes this case emit twice.
test('two workers racing the same run emit one delivery, not two', async () => {
  const f = await createAutomationFixture({ contacts: 1, slug: 'emit-h' })
  await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['automation.run.stopped'] })
  const automation = await createAutomation(f.orgId, f.userId, { name: 'Series', trigger: { type: 'event', name: 'order.created' }, steps: [sendStep()], reentry: 'once' })
  await activateAutomation(f.orgId, automation.id, { queue })
  // A bounced contact makes executeRun stop the run, which is a conditional update both callers reach.
  await testPrisma.contact.update({ where: { id: f.contactIds[0] }, data: { status: 'bounced' } })
  const run = await testPrisma.automationRun.create({
    data: { organizationId: f.orgId, automationId: automation.id, contactId: f.contactIds[0], stepsSnapshot: [sendStep()], state: 'running' },
  })

  await Promise.all([executeRun(run.id, { queue }), executeRun(run.id, { queue })])

  expect((await testPrisma.automationRun.findUniqueOrThrow({ where: { id: run.id } })).stopReason).toBe('contact_undeliverable')
  const rows = await testPrisma.webhookDelivery.findMany({ where: { organizationId: f.orgId } })
  expect(rows).toHaveLength(1)
  expect(rows[0].eventType).toBe('automation.run.stopped')
})
