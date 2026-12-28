import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { getLinkClicks } from '@/lib/campaigns/link-clicks'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
beforeEach(async () => {
  await resetDatabase()
  f = await createCampaignFixture()
})

const click = (link: string, automated = false) => ({ type: 'click' as const, payload: { click: { link } }, occurredAt: new Date(), automated })

async function message(campaignId: string, clicks: ReturnType<typeof click>[]) {
  return testPrisma.message.create({ data: { organizationId: f.orgId, to: ['a@x.io'], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', state: 'delivered', campaignId, events: { create: clicks } } })
}

test('counts people and clicks per link, folds per-recipient links and ignores scanners', async () => {
  const c = await testPrisma.campaign.create({ data: { organizationId: f.orgId, name: 'C', subject: 's', from: 'hello@acme.io', listId: f.listId, html: 'h', state: 'sent', createdById: f.userId } })
  await message(c.id, [click('https://shop.io/a'), click('https://shop.io/a'), click('https://ravn.io/u/tokenONE')])
  await message(c.id, [click('https://shop.io/a'), click('https://shop.io/b'), click('https://ravn.io/u/tokenTWO'), click('https://ravn.io/w/abc')])
  await message(c.id, [click('https://shop.io/b', true)])

  expect(await getLinkClicks(f.orgId, c.id)).toEqual([
    { url: 'https://shop.io/a', label: null, people: 2, clicks: 3 },
    { url: 'https://ravn.io/u/', label: 'Unsubscribe link', people: 2, clicks: 2 },
    { url: 'https://ravn.io/w/', label: 'View in browser', people: 1, clicks: 1 },
    { url: 'https://shop.io/b', label: null, people: 1, clicks: 1 },
  ])
})
