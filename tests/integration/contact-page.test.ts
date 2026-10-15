import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createList } from '@/lib/contacts/lists'
import { contactTotals, listContactPage, upsertContact } from '@/lib/contacts/contacts'

const EMAILS = ['c@x.io', 'a@x.io', 'b@x.io']

let orgId: string

beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
  await createList(orgId, { name: 'News' })
  for (const [i, email] of EMAILS.entries()) {
    const { contact } = await upsertContact(orgId, { email, tags: i === 0 ? ['vip'] : [], lists: i === 1 ? ['news'] : undefined, source: 'manual' })
    // Every row is created in the same tick, so the date sorts can only be asserted against
    // timestamps written explicitly. Raw SQL because Prisma overwrites an @updatedAt field.
    await testPrisma.$executeRaw`
      UPDATE "Contact"
      SET "createdAt" = ${new Date(Date.UTC(2026, 0, i + 1))}, "updatedAt" = ${new Date(Date.UTC(2026, 1, EMAILS.length - i))}
      WHERE id = ${contact.id}
    `
  }
})

test('page slices by filter, sort and page, and reports a total for the filtered set', async () => {
  const all = await listContactPage(orgId)
  expect(all.total).toBe(3)
  expect(all.pages).toBe(1)

  const byEmail = await listContactPage(orgId, { sort: 'email_asc' })
  expect(byEmail.items.map((c) => c.email)).toEqual(['a@x.io', 'b@x.io', 'c@x.io'])
  const reversed = await listContactPage(orgId, { sort: 'email_desc' })
  expect(reversed.items.map((c) => c.email)).toEqual(['c@x.io', 'b@x.io', 'a@x.io'])

  expect((await listContactPage(orgId, { tag: 'vip' })).items.map((c) => c.email)).toEqual(['c@x.io'])
  expect((await listContactPage(orgId, { list: 'news' })).items.map((c) => c.email)).toEqual(['a@x.io'])
  expect((await listContactPage(orgId, { search: 'a@' })).items.map((c) => c.email)).toEqual(['a@x.io'])

  const filtered = await listContactPage(orgId, { tag: 'vip' })
  expect(filtered.total).toBe(1)
})

test('the date sorts order by the column they name', async () => {
  // createdAt ascends c, a, b; updatedAt descends c, a, b.
  expect((await listContactPage(orgId)).items.map((c) => c.email)).toEqual(['b@x.io', 'a@x.io', 'c@x.io'])
  expect((await listContactPage(orgId, { sort: 'added' })).items.map((c) => c.email)).toEqual(['b@x.io', 'a@x.io', 'c@x.io'])
  expect((await listContactPage(orgId, { sort: 'oldest' })).items.map((c) => c.email)).toEqual(['c@x.io', 'a@x.io', 'b@x.io'])
  expect((await listContactPage(orgId, { sort: 'changed' })).items.map((c) => c.email)).toEqual(['c@x.io', 'a@x.io', 'b@x.io'])
})

test('the status filter narrows to that status', async () => {
  await testPrisma.contact.updateMany({ where: { organizationId: orgId, email: 'a@x.io' }, data: { status: 'unsubscribed' } })
  const unsubscribed = await listContactPage(orgId, { status: 'unsubscribed' })
  expect(unsubscribed.items.map((c) => c.email)).toEqual(['a@x.io'])
  expect(unsubscribed.total).toBe(1)
  expect((await listContactPage(orgId, { status: 'active' })).total).toBe(2)
  expect(await contactTotals(orgId)).toEqual({ total: 3, subscribed: 2 })
})

test('paging splits the rows and clamps a page past the end to the last one', async () => {
  const first = await listContactPage(orgId, { sort: 'email_asc', perPage: 2 })
  expect(first.items.map((c) => c.email)).toEqual(['a@x.io', 'b@x.io'])
  expect(first).toMatchObject({ page: 1, pages: 2, total: 3 })

  const second = await listContactPage(orgId, { sort: 'email_asc', perPage: 2, page: 2 })
  expect(second.items.map((c) => c.email)).toEqual(['c@x.io'])

  const past = await listContactPage(orgId, { sort: 'email_asc', perPage: 2, page: 99 })
  expect(past.page).toBe(2)
  expect(past.items.map((c) => c.email)).toEqual(['c@x.io'])
})

test('an empty audience still reports a page, and totals ignore the filters', async () => {
  const other = (await createTestOrg({ slug: 'other', email: 'o@example.com' })).org.id
  const empty = await listContactPage(other)
  expect(empty).toMatchObject({ items: [], total: 0, page: 1, pages: 1 })

  await upsertContact(orgId, { email: 'gone@x.io', source: 'manual' })
  expect(await contactTotals(orgId)).toEqual({ total: 4, subscribed: 4 })
  expect(await contactTotals(other)).toEqual({ total: 0, subscribed: 0 })
})
