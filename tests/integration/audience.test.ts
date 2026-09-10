import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { addSuppression } from '@/lib/email/suppression'
import { audiencePage, countAudience } from '@/lib/contacts/audience'

beforeEach(resetDatabase)

test('excludes unsubscribed memberships, inactive contacts, suppressed emails and non-matching tags', async () => {
  const f = await createCampaignFixture({ contacts: 6 })
  const [a, b, c, d, e] = f.contactIds
  await testPrisma.listMembership.update({ where: { contactId_listId: { contactId: a, listId: f.listId } }, data: { status: 'unsubscribed' } })
  await testPrisma.contact.update({ where: { id: b }, data: { status: 'unsubscribed' } })
  await testPrisma.contact.update({ where: { id: c }, data: { status: 'bounced' } })
  await testPrisma.contact.update({ where: { id: d }, data: { status: 'complained' } })
  await addSuppression(f.orgId, 'c4@x.io', 'manual')
  expect(e).toBeDefined()
  const filter = { organizationId: f.orgId, listId: f.listId, tagFilter: null, segmentFilter: null }
  expect(await countAudience(filter)).toBe(1)
  expect((await audiencePage(filter, { after: null, limit: 10 })).map((x) => x.email)).toEqual(['c5@x.io'])

  await testPrisma.contact.update({ where: { id: f.contactIds[5] }, data: { tags: ['vip'] } })
  expect(await countAudience({ ...filter, tagFilter: 'vip' })).toBe(1)
  expect(await countAudience({ ...filter, tagFilter: 'other' })).toBe(0)
})

test('pages by contact id and stays inside the organization and list', async () => {
  const f = await createCampaignFixture({ contacts: 5 })
  const filter = { organizationId: f.orgId, listId: f.listId, tagFilter: null, segmentFilter: null }
  const first = await audiencePage(filter, { after: null, limit: 2 })
  const second = await audiencePage(filter, { after: first[1].id, limit: 2 })
  const third = await audiencePage(filter, { after: second[1].id, limit: 2 })
  const all = [...first, ...second, ...third]
  expect(all).toHaveLength(5)
  expect(new Set(all.map((c) => c.id)).size).toBe(5)
  expect(all.map((c) => c.id)).toEqual([...all.map((c) => c.id)].sort())
  expect(first[0]).toMatchObject({ firstName: 'First0', attributes: { n: 0 }, tags: [] })

  const otherList = await testPrisma.list.create({ data: { organizationId: f.orgId, name: 'Other', slug: 'other' } })
  expect(await countAudience({ ...filter, listId: otherList.id })).toBe(0)
  const other = await createCampaignFixture({ contacts: 2, slug: 'other-org' })
  expect(await countAudience({ organizationId: other.orgId, listId: f.listId, tagFilter: null, segmentFilter: null })).toBe(0)
})
