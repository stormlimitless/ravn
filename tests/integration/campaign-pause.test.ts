import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { FakeSesSender } from '../helpers/fake-ses'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { cancelCampaign, createCampaign, scheduleCampaign } from '@/lib/campaigns/campaigns'
import { checkCampaignHealth, healthBreach, pauseCampaign, resumeCampaign } from '@/lib/campaigns/pause'
import { requeueStuckMessages } from '@/lib/ses/sync'
import { handleCampaignSend } from '@/worker/handlers/campaign-send'
import { handleEmailSend } from '@/worker/handlers/email-send'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
let queue: MemoryQueue

async function sending(contacts: number) {
  f = await createCampaignFixture({ contacts })
  queue = new MemoryQueue()
  const c = await createCampaign(f.orgId, f.userId, { name: 'Launch', subject: 'Hi', from: 'news@acme.io', listId: f.listId, html: '<html><body><p>Hello</p></body></html>' })
  await scheduleCampaign(f.orgId, c.id, new Date(), { queue })
  queue.jobs = []
  await handleCampaignSend({ campaignId: c.id }, { queue })
  return c.id
}

beforeEach(async () => {
  await resetDatabase()
  setQueue(new MemoryQueue())
})
afterEach(() => setQueue(null))

test('healthBreach waits for a sample before judging a rate', () => {
  expect(healthBreach({ sent: 50, bounced: 10, complained: 0 })).toBeNull()
  expect(healthBreach({ sent: 100, bounced: 2, complained: 0 })).toBeNull()
  expect(healthBreach({ sent: 100, bounced: 3, complained: 0 })).toMatch(/Hard bounces reached 3\.0%/)
  expect(healthBreach({ sent: 1000, bounced: 0, complained: 5 })).toBeNull()
  expect(healthBreach({ sent: 1250, bounced: 0, complained: 1 })).toBeNull()
  expect(healthBreach({ sent: 1250, bounced: 0, complained: 2 })).toMatch(/Spam complaints/)
})

test('a paused campaign holds its queued messages and resume sends them', async () => {
  const id = await sending(3)
  const jobs = queue.take('email.send')
  await pauseCampaign(f.orgId, id, 'Paused by test.')

  const ses = new FakeSesSender()
  for (const job of jobs) await handleEmailSend(job, { getSender: async () => ({ sender: ses, configurationSetName: null }) })
  expect(ses.calls).toHaveLength(0)
  expect(await testPrisma.message.count({ where: { campaignId: id, state: 'queued' } })).toBe(3)

  // The sync sweep must leave them alone rather than burn through their requeue budget.
  await testPrisma.message.updateMany({ where: { campaignId: id }, data: { updatedAt: new Date(Date.now() - 3600_000), scheduledFor: new Date(Date.now() - 3600_000) } })
  await requeueStuckMessages(f.orgId, queue)
  expect(queue.take('email.send')).toHaveLength(0)

  const resumed = await resumeCampaign(f.orgId, id, { queue })
  expect(resumed).toMatchObject({ state: 'sending', pausedReason: null })
  const again = queue.take('email.send')
  expect(again).toHaveLength(3)
  expect(queue.take('campaign.send')).toEqual([{ campaignId: id }])
  for (const job of again) await handleEmailSend(job, { getSender: async () => ({ sender: ses, configurationSetName: null }) })
  expect(ses.calls).toHaveLength(3)
})

test('pausing mid-expansion leaves the rest of the audience for resume', async () => {
  f = await createCampaignFixture({ contacts: 5 })
  queue = new MemoryQueue()
  const c = await createCampaign(f.orgId, f.userId, { name: 'Launch', subject: 'Hi', from: 'news@acme.io', listId: f.listId, html: '<p>Hello</p>' })
  await scheduleCampaign(f.orgId, c.id, new Date(), { queue })
  await testPrisma.campaign.update({ where: { id: c.id }, data: { state: 'sending', startedAt: new Date() } })
  await pauseCampaign(f.orgId, c.id, 'x')
  await handleCampaignSend({ campaignId: c.id }, { queue })
  expect(await testPrisma.message.count({ where: { campaignId: c.id } })).toBe(0)

  queue.jobs = []
  await resumeCampaign(f.orgId, c.id, { queue })
  for (const job of queue.take('campaign.send')) await handleCampaignSend(job, { queue })
  expect(await testPrisma.message.count({ where: { campaignId: c.id } })).toBe(5)
})

test('only sending campaigns pause and only paused ones resume; paused ones can be cancelled', async () => {
  const id = await sending(2)
  await expect(resumeCampaign(f.orgId, id, { queue })).rejects.toMatchObject({ code: 'invalid_state' })
  await pauseCampaign(f.orgId, id, 'x')
  await expect(pauseCampaign(f.orgId, id, 'x')).rejects.toMatchObject({ code: 'invalid_state' })
  await cancelCampaign(f.orgId, id)
  expect(await testPrisma.message.count({ where: { campaignId: id, state: 'failed', error: 'campaign_cancelled' } })).toBe(2)
})

test('the health check pauses a campaign whose bounce rate crosses the limit and emits a webhook', async () => {
  const id = await sending(100)
  await testPrisma.webhookEndpoint.create({ data: { organizationId: f.orgId, url: 'https://hooks.example.com/x', secret: 's', events: ['campaign.paused'] } })
  const messages = await testPrisma.message.findMany({ where: { campaignId: id }, select: { id: true }, orderBy: { id: 'asc' } })
  await testPrisma.message.updateMany({ where: { campaignId: id }, data: { state: 'delivered', sentAt: new Date() } })
  await testPrisma.message.updateMany({ where: { id: { in: messages.slice(0, 2).map((m) => m.id) } }, data: { state: 'bounced' } })
  expect(await checkCampaignHealth(f.orgId, id)).toBe(false)

  await testPrisma.message.update({ where: { id: messages[2].id }, data: { state: 'bounced' } })
  expect(await checkCampaignHealth(f.orgId, id)).toBe(true)
  const campaign = await testPrisma.campaign.findUniqueOrThrow({ where: { id } })
  expect(campaign.state).toBe('paused')
  expect(campaign.pausedReason).toMatch(/3\.0% of 100 sent/)
  expect(await testPrisma.webhookDelivery.count({ where: { eventType: 'campaign.paused' } })).toBe(1)
  expect(await checkCampaignHealth(f.orgId, id)).toBe(false)
})

test('a resumed campaign is judged on what it sends after resuming', async () => {
  const id = await sending(100)
  const earlier = new Date(Date.now() - 60_000)
  const messages = await testPrisma.message.findMany({ where: { campaignId: id }, select: { id: true }, orderBy: { id: 'asc' } })
  await testPrisma.message.updateMany({ where: { campaignId: id }, data: { state: 'delivered', sentAt: earlier } })
  await testPrisma.message.updateMany({ where: { id: { in: messages.slice(0, 5).map((m) => m.id) } }, data: { state: 'bounced' } })
  expect(await checkCampaignHealth(f.orgId, id)).toBe(true)

  await resumeCampaign(f.orgId, id, { queue })
  expect(await checkCampaignHealth(f.orgId, id)).toBe(false)
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id } })).state).toBe('sending')
})
