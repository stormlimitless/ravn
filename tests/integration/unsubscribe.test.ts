import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { applyUnsubscribe, signUnsubscribeToken } from '@/lib/campaigns/unsubscribe'
import { GET, POST } from '@/app/u/[token]/route'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
let campaignId: string
let token: string

beforeEach(async () => {
  await resetDatabase()
  setQueue(new MemoryQueue())
  f = await createCampaignFixture({ contacts: 2 })
  const campaign = await testPrisma.campaign.create({ data: { organizationId: f.orgId, name: 'C', subject: 'S', from: 'hello@acme.io', listId: f.listId, html: 'h', state: 'sending', createdById: f.userId } })
  campaignId = campaign.id
  await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['c0@x.io'], from: 'hello@acme.io', subject: 'S', html: 'h', text: 't', state: 'sent', campaignId, contactId: f.contactIds[0] } })
  token = signUnsubscribeToken({ contactId: f.contactIds[0], listId: f.listId, campaignId })
})
afterEach(() => setQueue(null))

const call = (method: 'GET' | 'POST', t: string, body?: string) => {
  const req = new Request(`http://localhost:3000/u/${t}`, { method, headers: body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}, body })
  const ctx = { params: Promise.resolve({ token: t }) }
  return method === 'GET' ? GET(req, ctx) : POST(req, ctx)
}

test('GET shows the list name and never the email; invalid token is 404', async () => {
  const res = await call('GET', token)
  expect(res.status).toBe(200)
  const html = await res.text()
  expect(html).toContain('News')
  expect(html).not.toContain('c0@x.io')
  expect((await call('GET', 'nope')).status).toBe(404)
  const other = await createCampaignFixture({ slug: 'other' })
  const foreign = signUnsubscribeToken({ contactId: f.contactIds[0], listId: other.listId, campaignId })
  expect((await call('GET', foreign)).status).toBe(404)
  expect((await call('POST', foreign, 'scope=all')).status).toBe(404)
  expect((await testPrisma.contact.findUniqueOrThrow({ where: { id: f.contactIds[0] } })).status).toBe('active')
})

test('POST list scope unsubscribes the membership only and records one event', async () => {
  const secondList = await testPrisma.list.create({ data: { organizationId: f.orgId, name: 'VIP', slug: 'vip' } })
  await testPrisma.listMembership.create({ data: { organizationId: f.orgId, contactId: f.contactIds[0], listId: secondList.id } })
  const res = await call('POST', token, 'List-Unsubscribe=One-Click')
  expect(res.status).toBe(200)
  const membership = await testPrisma.listMembership.findUniqueOrThrow({ where: { contactId_listId: { contactId: f.contactIds[0], listId: f.listId } } })
  expect(membership.status).toBe('unsubscribed')
  const otherMembership = await testPrisma.listMembership.findUniqueOrThrow({ where: { contactId_listId: { contactId: f.contactIds[0], listId: secondList.id } } })
  expect(otherMembership.status).toBe('subscribed')
  expect((await testPrisma.contact.findUniqueOrThrow({ where: { id: f.contactIds[0] } })).status).toBe('active')
  expect(await testPrisma.messageEvent.count({ where: { type: 'unsubscribe' } })).toBe(1)
  expect((await call('POST', token, 'scope=list')).status).toBe(200)
  expect(await testPrisma.messageEvent.count({ where: { type: 'unsubscribe' } })).toBe(1)
})

test('POST all scope also marks the contact unsubscribed and works without a message', async () => {
  const secondList = await testPrisma.list.create({ data: { organizationId: f.orgId, name: 'VIP', slug: 'vip' } })
  await testPrisma.listMembership.create({ data: { organizationId: f.orgId, contactId: f.contactIds[0], listId: secondList.id } })
  expect((await call('POST', token, 'scope=all')).status).toBe(200)
  expect((await testPrisma.contact.findUniqueOrThrow({ where: { id: f.contactIds[0] } })).status).toBe('unsubscribed')
  const memberships = await testPrisma.listMembership.findMany({ where: { contactId: f.contactIds[0] } })
  expect(memberships).toHaveLength(2)
  expect(memberships.every((m) => m.status === 'unsubscribed')).toBe(true)
  const noMessage = signUnsubscribeToken({ contactId: f.contactIds[1], listId: f.listId, campaignId })
  expect(await applyUnsubscribe(noMessage, 'all')).toEqual({ ok: true, listName: 'News' })
  expect((await testPrisma.contact.findUniqueOrThrow({ where: { id: f.contactIds[1] } })).status).toBe('unsubscribed')
  expect((await call('POST', 'bad', 'scope=all')).status).toBe(404)
})

test('a token issued for an automation run records the event on the run message', async () => {
  const automation = await testPrisma.automation.create({ data: { organizationId: f.orgId, name: 'W', triggerType: 'list_subscribed', triggerListId: f.listId, steps: [], createdById: f.userId } })
  const run = await testPrisma.automationRun.create({ data: { organizationId: f.orgId, automationId: automation.id, contactId: f.contactIds[1], stepsSnapshot: [] } })
  const message = await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['c1@x.io'], from: 'hello@acme.io', subject: 'S', html: 'h', text: 't', state: 'sent', automationRunId: run.id, contactId: f.contactIds[1] } })
  const runToken = signUnsubscribeToken({ contactId: f.contactIds[1], listId: f.listId, campaignId: run.id })
  expect((await call('POST', runToken, 'scope=list')).status).toBe(200)
  expect(await testPrisma.messageEvent.count({ where: { messageId: message.id, type: 'unsubscribe' } })).toBe(1)
})
