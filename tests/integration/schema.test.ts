import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'

beforeEach(resetDatabase)

test('organization with message and event round-trips', async () => {
  const org = await testPrisma.organization.create({ data: { name: 'Acme', slug: 'acme' } })
  const message = await testPrisma.message.create({
    data: {
      organizationId: org.id,
      to: ['a@example.com'],
      from: 'no-reply@acme.test',
      subject: 'Hi',
      html: '<p>Hi</p>',
      text: 'Hi',
      events: { create: { type: 'delivery', payload: {}, occurredAt: new Date() } },
    },
    include: { events: true },
  })
  expect(message.state).toBe('queued')
  expect(message.events).toHaveLength(1)
})

test('idempotency key is unique per organization', async () => {
  const org = await testPrisma.organization.create({ data: { name: 'Acme', slug: 'acme' } })
  const base = { organizationId: org.id, to: ['a@example.com'], from: 'x@acme.test', subject: 's', html: 'h', text: 't', idempotencyKey: 'k1' }
  await testPrisma.message.create({ data: base })
  await expect(testPrisma.message.create({ data: base })).rejects.toThrow()
})

test('contact, list, membership, campaign and recipient round-trip with tenant columns', async () => {
  const org = await testPrisma.organization.create({ data: { name: 'Acme', slug: 'acme' } })
  const user = await testPrisma.user.create({ data: { email: 'u@acme.test', name: 'U', passwordHash: 'x' } })
  const list = await testPrisma.list.create({ data: { organizationId: org.id, name: 'News', slug: 'news' } })
  const contact = await testPrisma.contact.create({ data: { organizationId: org.id, email: 'a@example.com', tags: ['vip'], attributes: { plan: 'pro' } } })
  await testPrisma.listMembership.create({ data: { organizationId: org.id, contactId: contact.id, listId: list.id } })
  const campaign = await testPrisma.campaign.create({ data: { organizationId: org.id, name: 'C', subject: 'S', from: 'x@acme.test', listId: list.id, html: '<p>x</p>', createdById: user.id } })
  const message = await testPrisma.message.create({ data: { organizationId: org.id, to: [contact.email], from: 'x@acme.test', subject: 'S', html: 'h', text: 't', campaignId: campaign.id, contactId: contact.id, headers: { 'List-Unsubscribe': '<https://x>' }, scheduledFor: new Date() } })
  await testPrisma.campaignRecipient.create({ data: { organizationId: org.id, campaignId: campaign.id, contactId: contact.id, messageId: message.id } })
  expect(contact.status).toBe('active')
  expect(campaign.state).toBe('draft')
  await expect(testPrisma.contact.create({ data: { organizationId: org.id, email: 'a@example.com' } })).rejects.toThrow()
  await expect(testPrisma.campaignRecipient.create({ data: { organizationId: org.id, campaignId: campaign.id, contactId: contact.id } })).rejects.toThrow()
  await testPrisma.contact.delete({ where: { id: contact.id } })
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: message.id } })).contactId).toBeNull()
})

test('event, automation and run round-trip; run uniqueness and cascades hold', async () => {
  const org = await testPrisma.organization.create({ data: { name: 'Acme', slug: 'acme' } })
  const user = await testPrisma.user.create({ data: { email: 'u@acme.test', name: 'U', passwordHash: 'x' } })
  const list = await testPrisma.list.create({ data: { organizationId: org.id, name: 'News', slug: 'news' } })
  const contact = await testPrisma.contact.create({ data: { organizationId: org.id, email: 'a@example.com' } })
  const event = await testPrisma.event.create({ data: { organizationId: org.id, contactId: contact.id, name: 'order.created', properties: { total: 10 }, occurredAt: new Date() } })
  const automation = await testPrisma.automation.create({ data: { organizationId: org.id, name: 'Welcome', triggerType: 'list_subscribed', triggerListId: list.id, steps: [{ type: 'wait', seconds: 60 }], createdById: user.id } })
  const run = await testPrisma.automationRun.create({ data: { organizationId: org.id, automationId: automation.id, contactId: contact.id, eventId: event.id, stepsSnapshot: [{ type: 'wait', seconds: 60 }], nextAt: new Date() } })
  const message = await testPrisma.message.create({ data: { organizationId: org.id, to: [contact.email], from: 'x@acme.test', subject: 'S', html: 'h', text: 't', automationRunId: run.id, contactId: contact.id } })
  expect(run.state).toBe('running')
  expect(run.sequence).toBe(0)
  await expect(testPrisma.automationRun.create({ data: { organizationId: org.id, automationId: automation.id, contactId: contact.id, stepsSnapshot: [] } })).rejects.toThrow()
  await expect(testPrisma.list.delete({ where: { id: list.id } })).rejects.toThrow()
  await testPrisma.contact.delete({ where: { id: contact.id } })
  expect(await testPrisma.event.count()).toBe(0)
  expect(await testPrisma.automationRun.count()).toBe(0)
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: message.id } })).automationRunId).toBeNull()
})

test('a webhook endpoint owns deliveries and both cascade with the organization', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'wh-schema' })
  const endpoint = await testPrisma.webhookEndpoint.create({
    data: { organizationId: f.orgId, url: 'https://example.test/hook', secret: 'whsec_test', events: ['message.bounce'] },
  })
  expect(endpoint.state).toBe('active')
  expect(endpoint.failureCount).toBe(0)

  const delivery = await testPrisma.webhookDelivery.create({
    data: { organizationId: f.orgId, endpointId: endpoint.id, eventType: 'message.bounce', payload: { hello: 'world' } },
  })
  expect(delivery.state).toBe('pending')
  expect(delivery.attempts).toBe(0)

  await testPrisma.organization.delete({ where: { id: f.orgId } })
  expect(await testPrisma.webhookEndpoint.count({ where: { id: endpoint.id } })).toBe(0)
  expect(await testPrisma.webhookDelivery.count({ where: { id: delivery.id } })).toBe(0)
})
