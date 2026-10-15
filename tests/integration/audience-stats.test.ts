import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { upsertContact } from '@/lib/contacts/contacts'
import { getAudienceStats } from '@/app/(dashboard)/audience/data'

// A Thursday, so the week buckets are unambiguous.
const NOW = new Date('2026-10-15T12:00:00.000Z')
const DAY = 86_400_000

let orgId: string

async function contactAddedAt(email: string, daysAgo: number) {
  const { contact } = await upsertContact(orgId, { email, source: 'manual' })
  const at = new Date(NOW.getTime() - daysAgo * DAY)
  await testPrisma.$executeRaw`UPDATE "Contact" SET "createdAt" = ${at} WHERE id = ${contact.id}`
}

beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
})

test('the default range is 30 daily buckets ending today', async () => {
  const s = await getAudienceStats(orgId, {}, NOW)
  expect(s.range).toBe(30)
  expect(s.bucket).toBe('day')
  expect(s.series).toHaveLength(30)
  expect(s.series.at(-1)?.key).toBe('2026-10-15')
  expect(s.series[0].key).toBe('2026-09-16')
  expect(s.series.every((p) => p.added === 0)).toBe(true)
})

test('a contact lands in the bucket it was created in', async () => {
  await contactAddedAt('today@x.io', 0)
  await contactAddedAt('older@x.io', 3)
  const s = await getAudienceStats(orgId, {}, NOW)
  expect(s.added).toBe(2)
  expect(s.series.find((p) => p.key === '2026-10-15')?.added).toBe(1)
  expect(s.series.find((p) => p.key === '2026-10-12')?.added).toBe(1)
})

test('a shorter range excludes older contacts from the count and the series', async () => {
  await contactAddedAt('recent@x.io', 2)
  await contactAddedAt('old@x.io', 20)
  const week = await getAudienceStats(orgId, { range: 7 }, NOW)
  expect(week.added).toBe(1)
  expect(week.series).toHaveLength(7)
  expect(week.series.reduce((n, p) => n + p.added, 0)).toBe(1)
  // The 20-day-old contact counts as growth in the window before this one.
  expect(week.addedPrior).toBe(0)
  expect((await getAudienceStats(orgId, { range: 30 }, NOW)).added).toBe(2)
})

test('a year is charted in months, not 365 columns', async () => {
  await contactAddedAt('q1@x.io', 200)
  await contactAddedAt('now@x.io', 0)
  const s = await getAudienceStats(orgId, { range: 365 }, NOW)
  expect(s.bucket).toBe('month')
  expect(s.series.length).toBeLessThanOrEqual(13)
  expect(s.series.at(-1)).toEqual({ key: '2026-10-01', added: 1 })
  expect(s.series.find((p) => p.key === '2026-03-01')?.added).toBe(1)
})

test('the totals and the breakdown are scoped to the organization', async () => {
  await contactAddedAt('mine@x.io', 1)
  const other = (await createTestOrg({ slug: 'other', email: 'o@example.com' })).org.id
  await upsertContact(other, { email: 'theirs@x.io', source: 'manual' })
  const s = await getAudienceStats(orgId, {}, NOW)
  expect(s.total).toBe(1)
  expect(s.byStatus.active).toBe(1)
  expect(s.recent.map((c) => c.email)).toEqual(['mine@x.io'])
})
