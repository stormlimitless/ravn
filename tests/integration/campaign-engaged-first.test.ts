import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { createCampaign, scheduleCampaign } from '@/lib/campaigns/campaigns'
import { sendToRest } from '@/lib/campaigns/engaged-first'
import { handleCampaignSend } from '@/worker/handlers/campaign-send'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
let queue: MemoryQueue

beforeEach(async () => {
  await resetDatabase()
  setQueue(new MemoryQueue())
  f = await createCampaignFixture({ contacts: 3 })
  queue = new MemoryQueue()
})
afterEach(() => setQueue(null))

async function engage(contactIndex: number, opts: { automated?: boolean; daysAgo?: number } = {}) {
  const occurredAt = new Date(Date.now() - (opts.daysAgo ?? 1) * 86_400_000)
  await testPrisma.message.create({
    data: {
      organizationId: f.orgId, to: [`c${contactIndex}@x.io`], from: 'hello@acme.io', subject: 'earlier', html: 'h', text: 't', state: 'delivered', contactId: f.contactIds[contactIndex],
      events: { create: [{ type: 'click', payload: {}, occurredAt, automated: !!opts.automated }] },
    },
  })
}

test('an engaged-first campaign reaches recent readers, completes, then goes to the rest on request', async () => {
  await engage(0)
  await engage(1, { automated: true })
  await engage(2, { daysAgo: 120 })
  const c = await createCampaign(f.orgId, f.userId, { name: 'Launch', subject: 'Hi', from: 'news@acme.io', listId: f.listId, html: '<p>Hello</p>' })
  await testPrisma.campaign.update({ where: { id: c.id }, data: { engagedFirst: true } })
  await scheduleCampaign(f.orgId, c.id, new Date(), { queue })
  await handleCampaignSend({ campaignId: c.id }, { queue })

  const first = await testPrisma.campaignRecipient.findMany({ where: { campaignId: c.id } })
  expect(first.map((r) => r.contactId)).toEqual([f.contactIds[0]])
  await testPrisma.message.updateMany({ where: { campaignId: c.id }, data: { state: 'delivered' } })
  await handleCampaignSend({ campaignId: c.id }, { queue })
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id: c.id } })).state).toBe('sent')

  queue.jobs = []
  const released = await sendToRest(f.orgId, c.id, { queue })
  expect(released).toMatchObject({ state: 'sending', completedAt: null, expansionDone: false })
  await expect(sendToRest(f.orgId, c.id, { queue })).rejects.toMatchObject({ code: 'invalid_state' })
  for (const job of queue.take('campaign.send')) await handleCampaignSend(job, { queue })
  expect(await testPrisma.campaignRecipient.count({ where: { campaignId: c.id } })).toBe(3)
})
