import { beforeEach, expect, test } from 'vitest'
import { resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createList } from '@/lib/contacts/lists'
import { contactTotals, listContactPage, upsertContact } from '@/lib/contacts/contacts'

let orgId: string

beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
  await createList(orgId, { name: 'News' })
  for (const [i, email] of ['c@x.io', 'a@x.io', 'b@x.io'].entries()) {
    const { contact } = await upsertContact(orgId, { email, tags: i === 0 ? ['vip'] : [], lists: i === 1 ? ['news'] : undefined, source: 'manual' })
    // Distinct creation times so the date sorts are deterministic rather than tie-broken by id.
    await upsertContact(orgId, { email: contact.email })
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
