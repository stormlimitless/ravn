import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { getCampaignStats, percent, rateOf } from '@/lib/campaigns/stats'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
beforeEach(async () => {
  await resetDatabase()
  f = await createCampaignFixture()
})

async function campaign(name: string) {
  return testPrisma.campaign.create({ data: { organizationId: f.orgId, name, subject: 's', from: 'hello@acme.io', listId: f.listId, html: 'h', state: 'sending', createdById: f.userId } })
}

async function message(campaignId: string, state: 'queued' | 'sending' | 'sent' | 'delivered' | 'bounced' | 'complained' | 'failed', events: Array<'open' | 'click' | 'unsubscribe'> = []) {
  return testPrisma.message.create({ data: { organizationId: f.orgId, to: ['a@x.io'], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', state, campaignId, events: { create: events.map((type) => ({ type, payload: {}, occurredAt: new Date() })) } } })
}

test('aggregates per campaign, counting distinct messages per event type', async () => {
  const a = await campaign('A')
  const b = await campaign('B')
  await message(a.id, 'delivered', ['open', 'open', 'click'])
  await message(a.id, 'delivered', ['open', 'unsubscribe'])
  await message(a.id, 'bounced')
  await message(a.id, 'complained')
  await message(a.id, 'failed')
  await message(a.id, 'queued')
  await message(a.id, 'sending')
  await message(b.id, 'sent')
  const stats = await getCampaignStats(f.orgId, [a.id, b.id, 'missing'])
  expect(stats.get(a.id)).toEqual({ sent: 4, delivered: 2, opened: 2, clicked: 1, bounced: 1, complained: 1, failed: 1, queued: 2, unsubscribed: 1 })
  expect(stats.get(b.id)).toEqual({ sent: 1, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, failed: 0, queued: 0, unsubscribed: 0 })
  expect(stats.get('missing')).toEqual({ sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, failed: 0, queued: 0, unsubscribed: 0 })
  expect((await getCampaignStats(f.orgId, [])).size).toBe(0)
  const other = await createCampaignFixture({ slug: 'other' })
  expect((await getCampaignStats(other.orgId, [a.id])).get(a.id)?.sent).toBe(0)
})

test('opens and clicks from link scanners do not count', async () => {
  const a = await campaign('A')
  await testPrisma.message.create({
    data: {
      organizationId: f.orgId, to: ['a@x.io'], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', state: 'delivered', campaignId: a.id,
      events: { create: [{ type: 'open', payload: {}, occurredAt: new Date(), automated: true }, { type: 'click', payload: {}, occurredAt: new Date(), automated: true }] },
    },
  })
  await message(a.id, 'delivered', ['click'])
  expect((await getCampaignStats(f.orgId, [a.id])).get(a.id)).toMatchObject({ opened: 0, clicked: 1 })
})

test('rates', () => {
  expect(rateOf(1, 8)).toBe(0.125)
  expect(rateOf(1, 0)).toBe(0)
  expect(percent(1, 8)).toBe('12.5%')
  expect(percent(0, 0)).toBe('0.0%')
})
