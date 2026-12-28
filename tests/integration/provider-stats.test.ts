import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { getProviderStats } from '@/lib/campaigns/inbox-providers'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
beforeEach(async () => {
  await resetDatabase()
  f = await createCampaignFixture()
})

async function campaign(name: string) {
  return testPrisma.campaign.create({ data: { organizationId: f.orgId, name, subject: 's', from: 'hello@acme.io', listId: f.listId, html: 'h', state: 'sending', createdById: f.userId } })
}

async function message(campaignId: string, to: string, state: 'queued' | 'sent' | 'delivered' | 'bounced' | 'complained' | 'failed', events: Array<'open' | 'click'> = []) {
  return testPrisma.message.create({ data: { organizationId: f.orgId, to: [to], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', state, campaignId, events: { create: events.map((type) => ({ type, payload: {}, occurredAt: new Date() })) } } })
}

test('groups a campaign by inbox provider, merging domains of the same provider', async () => {
  const a = await campaign('A')
  const b = await campaign('B')
  await message(a.id, 'kari@gmail.com', 'delivered', ['open', 'open', 'click'])
  await message(a.id, 'ola@GoogleMail.com', 'delivered', ['open'])
  await message(a.id, 'per@gmail.com', 'bounced')
  await message(a.id, 'liv@hotmail.co.uk', 'complained')
  await message(a.id, 'ida@outlook.com', 'delivered')
  await message(a.id, 'jon@acme.io', 'sent')
  await message(a.id, 'eva@acme.io', 'failed')
  await message(a.id, 'ask@icloud.com', 'queued')
  await message(b.id, 'kim@yahoo.com', 'delivered')

  expect(await getProviderStats(f.orgId, a.id)).toEqual([
    { provider: 'Gmail', sent: 3, delivered: 2, opened: 2, clicked: 1, bounced: 1, complained: 0 },
    { provider: 'Outlook', sent: 2, delivered: 1, opened: 0, clicked: 0, bounced: 0, complained: 1 },
    { provider: 'Other', sent: 1, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0 },
  ])
  expect(await getProviderStats(f.orgId, b.id)).toEqual([{ provider: 'Yahoo', sent: 1, delivered: 1, opened: 0, clicked: 0, bounced: 0, complained: 0 }])
  const other = await createCampaignFixture({ slug: 'other' })
  expect(await getProviderStats(other.orgId, a.id)).toEqual([])
})
