import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { MemoryQueue } from '@/lib/queue/memory'
import { requeueStuckMessages } from '@/lib/ses/sync'
import { completeSendingCampaigns } from '@/lib/campaigns/expand'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
beforeEach(async () => {
  await resetDatabase()
  f = await createCampaignFixture()
})

test('requeue ignores queued messages whose send slot is still in the future', async () => {
  const old = new Date(Date.now() - 10 * 60_000)
  const mk = (scheduledFor: Date | null) =>
    testPrisma.message.create({ data: { organizationId: f.orgId, to: ['a@x.io'], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', updatedAt: old, scheduledFor } })
  const future = await mk(new Date(Date.now() + 30 * 60_000))
  const past = await mk(new Date(Date.now() - 10 * 60_000))
  const none = await mk(null)
  const queue = new MemoryQueue()
  await requeueStuckMessages(f.orgId, queue)
  const ids = queue.take('email.send').map((j) => j.messageId).sort()
  expect(ids).toEqual([past.id, none.id].sort())
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: future.id } })).requeueCount).toBe(0)
})

test('completeSendingCampaigns moves finished campaigns to sent', async () => {
  const done = await testPrisma.campaign.create({ data: { organizationId: f.orgId, name: 'A', subject: 's', from: 'hello@acme.io', listId: f.listId, html: 'h', state: 'sending', expansionDone: true, createdById: f.userId } })
  const busy = await testPrisma.campaign.create({ data: { organizationId: f.orgId, name: 'B', subject: 's', from: 'hello@acme.io', listId: f.listId, html: 'h', state: 'sending', expansionDone: true, createdById: f.userId } })
  await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['a@x.io'], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', campaignId: busy.id } })
  const expanding = await testPrisma.campaign.create({ data: { organizationId: f.orgId, name: 'C', subject: 's', from: 'hello@acme.io', listId: f.listId, html: 'h', state: 'sending', expansionDone: false, createdById: f.userId } })
  await completeSendingCampaigns(f.orgId, new MemoryQueue())
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id: done.id } })).state).toBe('sent')
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id: busy.id } })).state).toBe('sending')
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id: expanding.id } })).state).toBe('sending')
})

test('a stalled expansion is resumed once per stall and a fresh one is left alone', async () => {
  const mk = (name: string, updatedAt: Date) =>
    testPrisma.campaign.create({ data: { organizationId: f.orgId, name, subject: 's', from: 'hello@acme.io', listId: f.listId, html: 'h', state: 'sending', expansionDone: false, createdById: f.userId, updatedAt } })
  const stalledAt = new Date(Date.now() - 20 * 60_000)
  const stalled = await mk('Stalled', stalledAt)
  const fresh = await mk('Fresh', new Date(Date.now() - 60_000))
  const queue = new MemoryQueue()
  await completeSendingCampaigns(f.orgId, queue)
  await completeSendingCampaigns(f.orgId, queue)
  const jobs = queue.jobs.filter((j) => j.name === 'campaign.send')
  const unique = new Map(jobs.map((j) => [j.options?.singletonKey, j]))
  expect(unique.size).toBe(1)
  expect(jobs[0].data).toEqual({ campaignId: stalled.id })
  expect(jobs[0].options).toMatchObject({ singletonKey: `${stalled.id}:resume:${stalledAt.toISOString()}`, expireInSeconds: 6 * 3600 })
  expect(jobs.some((j) => (j.data as { campaignId: string }).campaignId === fresh.id)).toBe(false)
})
