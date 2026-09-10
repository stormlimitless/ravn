import { beforeEach, expect, test } from 'vitest'
import { testPrisma, resetDatabase } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { createTestOrg } from '../helpers/org'
import { audiencePage, countAudience } from '@/lib/contacts/audience'
import { listSegments } from '@/lib/segments/segments'
import { editorData } from '@/app/(dashboard)/campaigns/editor-data'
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

// The editor renders a controlled select. A campaign whose segment is missing from the options
// posts an empty segmentId on save, and the campaign silently starts sending to the whole list.
test('the campaign editor always offers the segment the campaign already uses', async () => {
  const { user } = await createTestOrg({ slug: 'author', email: 'author@example.com' })
  const older = await testPrisma.segment.create({ data: { organizationId: orgId, name: 'Older', slug: 'older', filter: proOnly, createdAt: new Date(0) } })
  await testPrisma.segment.createMany({
    data: Array.from({ length: 100 }, (_, i) => ({ organizationId: orgId, createdById: user.id, name: `Newer ${i}`, slug: `newer-${i}`, filter: proOnly })),
  })
  const page = await listSegments(orgId, { limit: 100 })
  expect(page.items.some((s) => s.id === older.id)).toBe(false)
  const data = await editorData(orgId, older.id)
  expect(data.segments.some((s) => s.id === older.id)).toBe(true)
})

test('suppression still wins over a matching segment', async () => {
  await testPrisma.suppression.create({ data: { organizationId: orgId, email: 'pro@x.io', reason: 'manual' } })
  expect(await countAudience({ organizationId: orgId, listId, tagFilter: null, segmentFilter: proOnly })).toBe(0)
})
