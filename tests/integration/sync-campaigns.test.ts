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
  await completeSendingCampaigns(f.orgId)
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id: done.id } })).state).toBe('sent')
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id: busy.id } })).state).toBe('sending')
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id: expanding.id } })).state).toBe('sending')
})
