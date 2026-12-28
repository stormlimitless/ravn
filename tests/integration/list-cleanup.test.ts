import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { MemoryQueue } from '@/lib/queue/memory'
import { findDormantContacts, markEngaged, retireUnresponsive, sendCheckIns, signStayToken, staySubscribed } from '@/lib/contacts/list-cleanup'
import { GET, POST } from '@/app/stay/[token]/route'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
let queue: MemoryQueue
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000)

async function campaignMessages(contactIndex: number, count: number, opts: { openLatest?: boolean; automatedOpen?: boolean; latestDaysAgo?: number } = {}) {
  const contactId = f.contactIds[contactIndex]
  for (let i = 0; i < count; i++) {
    const campaign = await testPrisma.campaign.create({ data: { organizationId: f.orgId, name: `C${i}`, subject: 's', from: 'hello@acme.io', listId: f.listId, html: 'h', state: 'sent', createdById: f.userId } })
    const createdAt = daysAgo((opts.latestDaysAgo ?? 5) + (count - 1 - i) * 7)
    const latest = i === count - 1
    const events = latest && (opts.openLatest || opts.automatedOpen) ? [{ type: 'open' as const, payload: {}, occurredAt: createdAt, automated: !!opts.automatedOpen }] : []
    await testPrisma.message.create({ data: { organizationId: f.orgId, to: [`c${contactIndex}@x.io`], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', state: 'delivered', campaignId: campaign.id, contactId, createdAt, events: { create: events } } })
  }
}

beforeEach(async () => {
  await resetDatabase()
  f = await createCampaignFixture({ contacts: 4 })
  queue = new MemoryQueue()
  await testPrisma.organization.update({ where: { id: f.orgId }, data: { sunsetAfter: 3 } })
})

test('only contacts who ignored their last N campaigns, the latest given time to be read, are dormant', async () => {
  await campaignMessages(0, 3)
  await campaignMessages(1, 3, { openLatest: true })
  await campaignMessages(2, 2)
  await campaignMessages(3, 3, { latestDaysAgo: 1 })
  expect((await findDormantContacts(f.orgId, 3)).map((c) => c.email)).toEqual(['c0@x.io'])
})

test('a scanner open does not save a contact from the check-in', async () => {
  await campaignMessages(0, 3, { automatedOpen: true })
  expect((await findDormantContacts(f.orgId, 3)).map((c) => c.email)).toEqual(['c0@x.io'])
})

test('the check-in goes out once, and an unanswered one makes the contact inactive', async () => {
  await campaignMessages(0, 3)
  expect(await sendCheckIns(f.orgId, { queue })).toBe(1)
  expect(await sendCheckIns(f.orgId, { queue })).toBe(0)
  const message = await testPrisma.message.findFirstOrThrow({ where: { tags: { has: 'check-in' } } })
  expect(message.html).toContain(`/stay/${signStayToken(f.contactIds[0])}`)

  expect(message.headers).toMatchObject({ 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' })
  expect(message.html).toContain('/u/')
  expect(message.subject).toBe('Do you still want emails from acme?')

  expect(await retireUnresponsive(f.orgId)).toBe(0)
  const sentAt = daysAgo(8)
  await testPrisma.contact.update({ where: { id: f.contactIds[0] }, data: { checkInSentAt: sentAt } })
  await testPrisma.message.update({ where: { id: message.id }, data: { createdAt: sentAt, state: 'delivered' } })
  expect(await retireUnresponsive(f.orgId)).toBe(1)
  expect((await testPrisma.contact.findUniqueOrThrow({ where: { id: f.contactIds[0] } })).status).toBe('inactive')
})

test('a check-in that never went out retires nobody and is tried again', async () => {
  await campaignMessages(0, 3)
  await sendCheckIns(f.orgId, { queue })
  const sentAt = daysAgo(8)
  await testPrisma.contact.update({ where: { id: f.contactIds[0] }, data: { checkInSentAt: sentAt } })
  await testPrisma.message.updateMany({ where: { tags: { has: 'check-in' } }, data: { createdAt: sentAt, state: 'failed' } })
  expect(await retireUnresponsive(f.orgId)).toBe(0)
  expect(await testPrisma.contact.findUniqueOrThrow({ where: { id: f.contactIds[0] } })).toMatchObject({ status: 'active', checkInSentAt: null })
})

test('cleanup does nothing when it is off or there is no default sender', async () => {
  await campaignMessages(0, 3)
  await testPrisma.organization.update({ where: { id: f.orgId }, data: { defaultFrom: null } })
  expect(await sendCheckIns(f.orgId, { queue })).toBe(0)
  await testPrisma.organization.update({ where: { id: f.orgId }, data: { defaultFrom: 'hello@acme.io', sunsetAfter: null } })
  expect(await sendCheckIns(f.orgId, { queue })).toBe(0)
})

test('answering the check-in, or any real engagement, makes the contact active again', async () => {
  const id = f.contactIds[0]
  await testPrisma.contact.update({ where: { id }, data: { status: 'inactive', checkInSentAt: daysAgo(10) } })
  const token = signStayToken(id)
  const params = { params: Promise.resolve({ token }) }
  expect(await (await GET(new Request('http://x'), params)).text()).toContain('Keep me subscribed')
  expect((await testPrisma.contact.findUniqueOrThrow({ where: { id } })).status).toBe('inactive')
  await POST(new Request('http://x', { method: 'POST' }), params)
  expect(await testPrisma.contact.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'active', checkInSentAt: null })

  await testPrisma.contact.update({ where: { id }, data: { checkInSentAt: daysAgo(1) } })
  await markEngaged(f.orgId, id)
  expect((await testPrisma.contact.findUniqueOrThrow({ where: { id } })).checkInSentAt).toBeNull()

  await testPrisma.contact.update({ where: { id }, data: { status: 'unsubscribed' } })
  await staySubscribed(token)
  expect((await testPrisma.contact.findUniqueOrThrow({ where: { id } })).status).toBe('unsubscribed')
  expect(await staySubscribed('nope')).toEqual({ ok: false })
})
