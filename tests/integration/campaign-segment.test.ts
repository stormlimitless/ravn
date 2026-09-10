import { beforeEach, expect, test } from 'vitest'
import { testPrisma, resetDatabase } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { audiencePage, countAudience } from '@/lib/contacts/audience'
import type { Filter } from '@/lib/segments/schemas'

let orgId = ''
let listId = ''

const proOnly: Filter = { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] }

beforeEach(async () => {
  await resetDatabase()
  const fixture = await createCampaignFixture({ contacts: 0, slug: 'camp' })
  orgId = fixture.orgId
  listId = fixture.listId
  for (const [email, plan] of [['pro@x.io', 'pro'], ['free@x.io', 'free']] as const) {
    const contact = await testPrisma.contact.create({ data: { organizationId: orgId, email, attributes: { plan } } })
    await testPrisma.listMembership.create({ data: { organizationId: orgId, contactId: contact.id, listId } })
  }
})

test('a null segment filter leaves the audience unchanged', async () => {
  expect(await countAudience({ organizationId: orgId, listId, tagFilter: null, segmentFilter: null })).toBe(2)
})

test('a segment filter narrows the list without replacing it', async () => {
  expect(await countAudience({ organizationId: orgId, listId, tagFilter: null, segmentFilter: proOnly })).toBe(1)
  const page = await audiencePage({ organizationId: orgId, listId, tagFilter: null, segmentFilter: proOnly }, { after: null, limit: 10 })
  expect(page.map((c) => c.email)).toEqual(['pro@x.io'])
})

// The list is still the audience. A segment narrows it; it must never widen it.
test('a matching contact outside the list is not pulled in', async () => {
  await testPrisma.contact.create({ data: { organizationId: orgId, email: 'outsider@x.io', attributes: { plan: 'pro' } } })
  expect(await countAudience({ organizationId: orgId, listId, tagFilter: null, segmentFilter: proOnly })).toBe(1)
})

test('a segment and a tag filter both apply', async () => {
  const contact = await testPrisma.contact.findFirstOrThrow({ where: { organizationId: orgId, email: 'pro@x.io' } })
  await testPrisma.contact.update({ where: { id: contact.id }, data: { tags: ['vip'] } })
  expect(await countAudience({ organizationId: orgId, listId, tagFilter: 'vip', segmentFilter: proOnly })).toBe(1)
  expect(await countAudience({ organizationId: orgId, listId, tagFilter: 'other', segmentFilter: proOnly })).toBe(0)
})

test('suppression still wins over a matching segment', async () => {
  await testPrisma.suppression.create({ data: { organizationId: orgId, email: 'pro@x.io', reason: 'manual' } })
  expect(await countAudience({ organizationId: orgId, listId, tagFilter: null, segmentFilter: proOnly })).toBe(0)
})
