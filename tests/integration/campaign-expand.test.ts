import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { FakeSesSender } from '../helpers/fake-ses'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { cancelCampaign, createCampaign, scheduleCampaign } from '@/lib/campaigns/campaigns'
import { completeCampaignIfDone, expandCampaign } from '@/lib/campaigns/expand'
import { handleCampaignSend } from '@/worker/handlers/campaign-send'
import { handleEmailSend } from '@/worker/handlers/email-send'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
let queue: MemoryQueue
const input = () => ({ name: 'Launch', subject: 'Hi {{contact.firstName}}', from: 'news@acme.io', fromName: 'Acme News', listId: f.listId, html: '<html><body><p>Hello {{contact.firstName}} ({{contact.n}})</p></body></html>' })

async function scheduled(contacts: number) {
  f = await createCampaignFixture({ contacts })
  queue = new MemoryQueue()
  const c = await createCampaign(f.orgId, f.userId, input())
  await scheduleCampaign(f.orgId, c.id, new Date(), { queue })
  queue.jobs = []
  return c.id
}

beforeEach(async () => {
  await resetDatabase()
  setQueue(new MemoryQueue())
})
afterEach(() => setQueue(null))

test('expands into one paced, personalised message per contact and completes after sending', async () => {
  const id = await scheduled(3)
  await handleCampaignSend({ campaignId: id }, { queue })
  const campaign = await testPrisma.campaign.findUniqueOrThrow({ where: { id } })
  expect(campaign).toMatchObject({ state: 'sending', recipientCount: 3, skippedCount: 0, expansionDone: true })
  expect(campaign.startedAt).not.toBeNull()

  const messages = await testPrisma.message.findMany({ where: { campaignId: id }, orderBy: { scheduledFor: 'asc' } })
  expect(messages).toHaveLength(3)
  expect(messages.map((m) => m.subject).sort()).toEqual(['Hi First0', 'Hi First1', 'Hi First2'])
  const first = messages[0]
  expect(f.contactIds).toContain(first.contactId)
  expect(first.to).toEqual([`c${f.contactIds.indexOf(first.contactId!)}@x.io`])
  expect(first).toMatchObject({ from: 'news@acme.io', fromName: 'Acme News', tags: ['campaign', id], idempotencyKey: `campaign:${id}:${first.contactId}` })
  expect(first.html).toContain('http://localhost:3000/u/')
  expect(first.html).toContain('Unsubscribe</a>.</p></body>')
  expect(first.text).toContain('Unsubscribe')
  expect(first.headers).toMatchObject({ 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' })
  expect((first.headers as Record<string, string>)['List-Unsubscribe']).toMatch(/^<http:\/\/localhost:3000\/u\/[A-Za-z0-9_-]+>, <mailto:unsubscribe@acme\.io\?subject=[A-Za-z0-9_-]+>$/)
  const slots = messages.map((m) => m.scheduledFor!.getTime())
  expect(slots[1] - slots[0]).toBe(1000)
  expect(slots[2] - slots[1]).toBe(1000)

  const jobs = queue.jobs.filter((j) => j.name === 'email.send')
  expect(jobs.map((j) => (j.data as { messageId: string }).messageId).sort()).toEqual(messages.map((m) => m.id).sort())
  expect(jobs.map((j) => j.options?.startAfter?.getTime()).sort()).toEqual(slots)
  expect(jobs.every((j) => j.options?.singletonKey === (j.data as { messageId: string }).messageId)).toBe(true)
  expect(await testPrisma.campaignRecipient.count({ where: { campaignId: id, messageId: { not: null } } })).toBe(3)

  expect(await completeCampaignIfDone(id)).toBe(false)
  const ses = new FakeSesSender()
  for (const m of messages) await handleEmailSend({ messageId: m.id }, { getSender: async () => ({ sender: ses, configurationSetName: null }) })
  expect(ses.calls[0].headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
  expect(await completeCampaignIfDone(id)).toBe(true)
  const done = await testPrisma.campaign.findUniqueOrThrow({ where: { id } })
  expect(done.state).toBe('sent')
  expect(done.completedAt).not.toBeNull()
})

test('resumes from the cursor after a crash without duplicating messages', async () => {
  const id = await scheduled(5)
  await testPrisma.campaign.update({ where: { id }, data: { state: 'sending', startedAt: new Date() } })
  let pages = 0
  await expect(expandCampaign(id, { queue, pageSize: 2, afterPage: async () => { if (++pages === 1) throw new Error('crash') } })).rejects.toThrow('crash')
  let campaign = await testPrisma.campaign.findUniqueOrThrow({ where: { id } })
  expect(campaign).toMatchObject({ recipientCount: 2, expansionDone: false })
  expect(campaign.expansionCursor).not.toBeNull()
  expect(await testPrisma.message.count({ where: { campaignId: id } })).toBe(2)

  await handleCampaignSend({ campaignId: id }, { queue })
  campaign = await testPrisma.campaign.findUniqueOrThrow({ where: { id } })
  expect(campaign).toMatchObject({ recipientCount: 5, skippedCount: 0, expansionDone: true })
  expect(await testPrisma.message.count({ where: { campaignId: id } })).toBe(5)
  expect(await testPrisma.campaignRecipient.count({ where: { campaignId: id } })).toBe(5)
  expect(queue.jobs.filter((j) => j.name === 'email.send')).toHaveLength(5)

  await handleCampaignSend({ campaignId: id }, { queue })
  expect(await testPrisma.message.count({ where: { campaignId: id } })).toBe(5)
})

test('per-contact send errors are recorded as skipped and the campaign still completes', async () => {
  const id = await scheduled(2)
  await testPrisma.sendingIdentity.updateMany({ where: { organizationId: f.orgId }, data: { status: 'pending' } })
  await handleCampaignSend({ campaignId: id }, { queue })
  const campaign = await testPrisma.campaign.findUniqueOrThrow({ where: { id } })
  expect(campaign).toMatchObject({ state: 'sent', recipientCount: 0, skippedCount: 2, expansionDone: true })
  const recipients = await testPrisma.campaignRecipient.findMany({ where: { campaignId: id } })
  expect(recipients).toHaveLength(2)
  expect(recipients[0].error).toMatch(/^no_sending_identity:/)
  expect(recipients[0].messageId).toBeNull()
  expect(await testPrisma.message.count()).toBe(0)
})

test('an audience that emptied after scheduling goes straight to sent', async () => {
  const id = await scheduled(1)
  await testPrisma.listMembership.updateMany({ where: { listId: f.listId }, data: { status: 'unsubscribed' } })
  await handleCampaignSend({ campaignId: id }, { queue })
  expect(await testPrisma.campaign.findUniqueOrThrow({ where: { id } })).toMatchObject({ state: 'sent', recipientCount: 0, expansionDone: true })
})

test('cancel during sending stops expansion at the page boundary and fails queued messages', async () => {
  const id = await scheduled(3)
  await testPrisma.campaign.update({ where: { id }, data: { state: 'sending', startedAt: new Date() } })
  await expandCampaign(id, { queue, pageSize: 1, afterPage: async () => { await cancelCampaign(f.orgId, id) } })
  const messages = await testPrisma.message.findMany({ where: { campaignId: id } })
  expect(messages).toHaveLength(1)
  expect(messages[0]).toMatchObject({ state: 'failed', error: 'campaign_cancelled' })
  expect(await testPrisma.campaign.findUniqueOrThrow({ where: { id } })).toMatchObject({ state: 'cancelled', recipientCount: 1, expansionDone: false })
  expect(await completeCampaignIfDone(id)).toBe(false)
})

test('a cancel that commits mid-page rolls the whole page back', async () => {
  const id = await scheduled(2)
  await testPrisma.campaign.update({ where: { id }, data: { state: 'sending', startedAt: new Date() } })
  await expect(expandCampaign(id, { queue, beforeCommit: async () => { await cancelCampaign(f.orgId, id) } })).resolves.toBeUndefined()
  expect(await testPrisma.message.count({ where: { campaignId: id } })).toBe(0)
  expect(queue.jobs.filter((j) => j.name === 'email.send')).toHaveLength(0)
  expect(await testPrisma.campaign.findUniqueOrThrow({ where: { id } })).toMatchObject({ state: 'cancelled', recipientCount: 0, expansionDone: false })
  expect((await testPrisma.organization.findUniqueOrThrow({ where: { id: f.orgId } })).sendSlotCursor).toBeNull()
})

test('a cancelled scheduled campaign is ignored by the handler', async () => {
  const id = await scheduled(2)
  await cancelCampaign(f.orgId, id)
  await handleCampaignSend({ campaignId: id }, { queue })
  expect(await testPrisma.message.count()).toBe(0)
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id } })).state).toBe('cancelled')
})

test('does not claim a campaign whose send time is still in the future', async () => {
  const id = await scheduled(2)
  await testPrisma.campaign.update({ where: { id }, data: { scheduledAt: new Date(Date.now() + 60 * 60_000) } })
  await handleCampaignSend({ campaignId: id }, { queue })
  const campaign = await testPrisma.campaign.findUniqueOrThrow({ where: { id } })
  expect(campaign.state).toBe('scheduled')
  expect(await testPrisma.message.count({ where: { campaignId: id } })).toBe(0)
})
