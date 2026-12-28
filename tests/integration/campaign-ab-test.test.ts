import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { createCampaign, scheduleCampaign } from '@/lib/campaigns/campaigns'
import { chooseWinner, testBucket, variantFor } from '@/lib/campaigns/ab-test'
import { completeSendingCampaigns } from '@/lib/campaigns/expand'
import { handleCampaignSend } from '@/worker/handlers/campaign-send'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
let queue: MemoryQueue

async function testCampaign(contacts: number, testPercent = 50) {
  f = await createCampaignFixture({ contacts })
  queue = new MemoryQueue()
  const c = await createCampaign(f.orgId, f.userId, { name: 'Launch', subject: 'Subject A', from: 'news@acme.io', listId: f.listId, html: '<p>Hello</p>' })
  await testPrisma.campaign.update({ where: { id: c.id }, data: { testSubjects: ['Subject B'], testPercent, testMetric: 'opens', testHours: 2 } })
  await scheduleCampaign(f.orgId, c.id, new Date(), { queue })
  queue.jobs = []
  return c.id
}

beforeEach(async () => {
  await resetDatabase()
  setQueue(new MemoryQueue())
})
afterEach(() => setQueue(null))

test('variantFor splits the test group evenly and holds the rest back until a winner exists', () => {
  const c = { id: 'camp', subject: 'A', testSubjects: ['B'], testPercent: 20, testWinner: null }
  const ids = Array.from({ length: 2000 }, (_, i) => `contact${i}`)
  const variants = ids.map((id) => variantFor(c, id))
  const inTest = variants.filter((v) => v !== null).length
  expect(inTest / ids.length).toBeGreaterThan(0.15)
  expect(inTest / ids.length).toBeLessThan(0.25)
  expect(variants.filter((v) => v === 1).length / inTest).toBeGreaterThan(0.4)
  const three = { ...c, testSubjects: ['B', 'C'], testPercent: 10 }
  const shares = [0, 1, 2].map((v) => ids.filter((id) => variantFor(three, id) === v).length)
  expect(Math.max(...shares) / Math.min(...shares)).toBeLessThan(1.5)
  expect(variantFor(c, 'contact7')).toBe(variantFor(c, 'contact7'))
  expect(variantFor({ ...c, testWinner: 1 }, 'contact7')).toBe(1)
  expect(variantFor({ ...c, testPercent: null }, 'contact7')).toBe(0)
  expect(testBucket('camp', 'x')).toBeLessThan(100)
})

test('chooseWinner compares rates and breaks ties towards the first variant', () => {
  const stats = [{ variant: 0, subject: 'A', sent: 100, opened: 20, clicked: 5 }, { variant: 1, subject: 'B', sent: 50, opened: 15, clicked: 1 }]
  expect(chooseWinner(stats, 'opens')).toBe(1)
  expect(chooseWinner(stats, 'clicks')).toBe(0)
  expect(chooseWinner(stats.map((s) => ({ ...s, opened: 0, clicked: 0 })), 'opens')).toBe(0)
})

test('the test group gets its variants, the winner goes to the holdout, then the campaign completes', async () => {
  const id = await testCampaign(40)
  await handleCampaignSend({ campaignId: id }, { queue })

  const claimed = await testPrisma.campaign.findUniqueOrThrow({ where: { id } })
  expect(claimed).toMatchObject({ state: 'sending', expansionDone: true, testWinner: null })
  expect(claimed.testEndsAt!.getTime() - claimed.startedAt!.getTime()).toBe(2 * 3600_000)
  const winnerJob = queue.jobs.find((j) => j.name === 'campaign.send')
  expect(winnerJob?.options).toMatchObject({ startAfter: claimed.testEndsAt })

  const first = await testPrisma.campaignRecipient.findMany({ where: { campaignId: id }, include: { message: true } })
  expect(first.length).toBeGreaterThan(0)
  expect(first.length).toBeLessThan(40)
  for (const r of first) expect(r.message!.subject).toBe(r.variant === 0 ? 'Subject A' : 'Subject B')
  // Waiting on the winner, so nothing to complete even with every message out.
  await testPrisma.message.updateMany({ where: { campaignId: id }, data: { state: 'delivered' } })
  await handleCampaignSend({ campaignId: id }, { queue })
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id } })).state).toBe('sending')

  const b = first.filter((r) => r.variant === 1)
  for (const r of b) await testPrisma.messageEvent.create({ data: { messageId: r.messageId!, type: 'open', payload: {}, occurredAt: new Date() } })
  await testPrisma.campaign.update({ where: { id }, data: { testEndsAt: new Date(Date.now() - 1000) } })
  await handleCampaignSend({ campaignId: id }, { queue })

  const decided = await testPrisma.campaign.findUniqueOrThrow({ where: { id } })
  expect(decided.testWinner).toBe(1)
  const all = await testPrisma.campaignRecipient.findMany({ where: { campaignId: id }, include: { message: true } })
  expect(all).toHaveLength(40)
  const holdout = all.filter((r) => !first.some((t) => t.id === r.id))
  expect(holdout.every((r) => r.variant === 1 && r.message!.subject === 'Subject B')).toBe(true)

  await testPrisma.message.updateMany({ where: { campaignId: id }, data: { state: 'delivered' } })
  await handleCampaignSend({ campaignId: id }, { queue })
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id } })).state).toBe('sent')
})

test('the winner waits until the whole test group has been sent', async () => {
  const id = await testCampaign(40)
  await handleCampaignSend({ campaignId: id }, { queue })
  await testPrisma.campaign.update({ where: { id }, data: { testEndsAt: new Date(Date.now() - 1000) } })
  await handleCampaignSend({ campaignId: id }, { queue })
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id } })).testWinner).toBeNull()
  await testPrisma.message.updateMany({ where: { campaignId: id }, data: { state: 'delivered' } })
  await handleCampaignSend({ campaignId: id }, { queue })
  expect((await testPrisma.campaign.findUniqueOrThrow({ where: { id } })).testWinner).not.toBeNull()
})

test('the sync sweep re-enqueues an overdue winner pick', async () => {
  const id = await testCampaign(10)
  await handleCampaignSend({ campaignId: id }, { queue })
  queue.jobs = []
  await testPrisma.campaign.update({ where: { id }, data: { testEndsAt: new Date(Date.now() - 3600_000) } })
  await completeSendingCampaigns(f.orgId, queue)
  expect(queue.jobs.filter((j) => j.name === 'campaign.send').map((j) => j.data)).toEqual([{ campaignId: id }])
})

test('scheduling renders every test subject', async () => {
  f = await createCampaignFixture({ contacts: 1 })
  queue = new MemoryQueue()
  const c = await createCampaign(f.orgId, f.userId, { name: 'Launch', subject: 'Fine', from: 'news@acme.io', listId: f.listId, html: '<p>Hello</p>' })
  await testPrisma.campaign.update({ where: { id: c.id }, data: { testSubjects: ['Broken {{#if}}'], testPercent: 20 } })
  await expect(scheduleCampaign(f.orgId, c.id, new Date(), { queue })).rejects.toMatchObject({ code: 'render_error' })
})
