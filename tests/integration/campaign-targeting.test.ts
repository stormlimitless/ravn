import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { createCampaign, scheduleCampaign } from '@/lib/campaigns/campaigns'
import { countTargetedAudience, EXCLUSION_REASON_PREFIX, excludedAudiencePage, type TargetingFilter } from '@/lib/campaigns/audience-targeting'
import { handleCampaignSend } from '@/worker/handlers/campaign-send'
import type { Filter } from '@/lib/segments/schemas'

let f: Awaited<ReturnType<typeof createCampaignFixture>>

beforeEach(async () => {
  await resetDatabase()
  setQueue(new MemoryQueue())
  f = await createCampaignFixture({ contacts: 5 })
  // c0 and c1 carry the tag the campaign will exclude; c4 matches the excluded segment.
  await testPrisma.contact.updateMany({ where: { email: { in: ['c0@x.io', 'c1@x.io'] } }, data: { tags: ['vip'] } })
  await testPrisma.contact.update({ where: { organizationId_email: { organizationId: f.orgId, email: 'c4@x.io' } }, data: { attributes: { plan: 'churned' } } })
})
afterEach(() => setQueue(null))

const base = (): TargetingFilter => ({ organizationId: f.orgId, listId: f.listId, tagFilter: null, segmentFilter: null, exclude: null })
const churned: Filter = { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'churned' }] }

test('an excluded tag or segment is removed from the recipient count', async () => {
  expect(await countTargetedAudience(base())).toBe(5)
  expect(await countTargetedAudience({ ...base(), exclude: { kind: 'tag', tag: 'vip' } })).toBe(3)
  expect(await countTargetedAudience({ ...base(), exclude: { kind: 'segment', filter: churned } })).toBe(4)
  // An exclusion that overlaps the include filter removes from it rather than widening it.
  expect(await countTargetedAudience({ ...base(), tagFilter: 'vip', exclude: { kind: 'tag', tag: 'vip' } })).toBe(0)
  expect(await countTargetedAudience({ ...base(), tagFilter: 'vip', exclude: { kind: 'segment', filter: churned } })).toBe(2)
})

test('the excluded set lists exactly the contacts the exclusion removes, and pages', async () => {
  const filter: TargetingFilter = { ...base(), exclude: { kind: 'tag', tag: 'vip' } }
  const ids = await excludedAudiencePage(filter, { after: null, limit: 10 })
  const emails = await testPrisma.contact.findMany({ where: { id: { in: ids } }, select: { email: true }, orderBy: { email: 'asc' } })
  expect(emails.map((c) => c.email)).toEqual(['c0@x.io', 'c1@x.io'])

  const first = await excludedAudiencePage(filter, { after: null, limit: 1 })
  const second = await excludedAudiencePage(filter, { after: first[0], limit: 1 })
  expect([...first, ...second].sort()).toEqual([...ids].sort())
  expect(await excludedAudiencePage(base(), { after: null, limit: 10 })).toEqual([])
})

test('recipient rows seeded for excluded contacts keep expansion from ever messaging them', async () => {
  const queue = new MemoryQueue()
  const campaign = await createCampaign(f.orgId, f.userId, {
    name: 'Launch',
    subject: 'Hi',
    from: 'news@acme.io',
    listId: f.listId,
    html: '<html><body><p>Hello</p></body></html>',
  })
  const excluded = await excludedAudiencePage({ ...base(), exclude: { kind: 'tag', tag: 'vip' } }, { after: null, limit: 1000 })
  await testPrisma.campaignRecipient.createMany({
    data: excluded.map((contactId) => ({ organizationId: f.orgId, campaignId: campaign.id, contactId, error: `${EXCLUSION_REASON_PREFIX} tag vip` })),
  })

  await scheduleCampaign(f.orgId, campaign.id, new Date(), { queue })
  await handleCampaignSend({ campaignId: campaign.id }, { queue })

  const after = await testPrisma.campaign.findUniqueOrThrow({ where: { id: campaign.id } })
  expect(after).toMatchObject({ recipientCount: 3, expansionDone: true })
  const messages = await testPrisma.message.findMany({ where: { campaignId: campaign.id }, select: { contactId: true } })
  expect(messages).toHaveLength(3)
  expect(messages.some((m) => excluded.includes(m.contactId!))).toBe(false)
  const rows = await testPrisma.campaignRecipient.findMany({ where: { campaignId: campaign.id, contactId: { in: excluded } } })
  expect(rows.every((r) => r.messageId === null && r.error?.startsWith(EXCLUSION_REASON_PREFIX))).toBe(true)
})
