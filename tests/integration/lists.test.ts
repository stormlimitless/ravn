import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createList, getList, getListById, listLists, listMembers } from '@/lib/contacts/lists'
import { resubscribeToList, subscribeToList, unsubscribeFromList } from '@/lib/contacts/memberships'

let orgId: string

beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
})

test('creates lists with derived or explicit slugs and rejects duplicates', async () => {
  const a = await createList(orgId, { name: 'Weekly News' })
  expect(a.slug).toBe('weekly-news')
  const b = await createList(orgId, { name: 'Other', slug: 'vip', description: 'Top customers' })
  expect(b.description).toBe('Top customers')
  await expect(createList(orgId, { name: 'Weekly News' })).rejects.toMatchObject({ code: 'slug_taken' })
  await expect(createList(orgId, { name: '!!!' })).rejects.toMatchObject({ code: 'invalid_slug' })
  const other = await createTestOrg({ slug: 'other', email: 'o@example.com' })
  await expect(createList(other.org.id, { name: 'Weekly News' })).resolves.toMatchObject({ slug: 'weekly-news' })
  expect(await getList(orgId, 'vip')).toMatchObject({ id: b.id })
  expect(await getList(other.org.id, 'vip')).toBeNull()
  expect(await getListById(other.org.id, b.id)).toBeNull()
})

test('subscribe is idempotent and never resubscribes after an unsubscribe', async () => {
  const list = await createList(orgId, { name: 'News' })
  const contact = await testPrisma.contact.create({ data: { organizationId: orgId, email: 'a@x.io' } })
  expect(await subscribeToList(orgId, contact.id, list.id)).toBe('subscribed')
  expect(await subscribeToList(orgId, contact.id, list.id)).toBe('already_subscribed')
  expect(await unsubscribeFromList(orgId, contact.id, list.id)).toBe(true)
  expect(await unsubscribeFromList(orgId, contact.id, list.id)).toBe(false)
  expect(await subscribeToList(orgId, contact.id, list.id)).toBe('previously_unsubscribed')
  const membership = await testPrisma.listMembership.findUniqueOrThrow({ where: { contactId_listId: { contactId: contact.id, listId: list.id } } })
  expect(membership.status).toBe('unsubscribed')
  expect(membership.unsubscribedAt).not.toBeNull()
})

test('subscribe refuses a contact that is not active', async () => {
  const list = await createList(orgId, { name: 'News' })
  const contact = await testPrisma.contact.create({ data: { organizationId: orgId, email: 'a@x.io', status: 'unsubscribed' } })
  expect(await subscribeToList(orgId, contact.id, list.id)).toBe('previously_unsubscribed')
  expect(await testPrisma.listMembership.findUnique({ where: { contactId_listId: { contactId: contact.id, listId: list.id } } })).toBeNull()
})

test('counts and members are scoped and paginated', async () => {
  const list = await createList(orgId, { name: 'News' })
  const ids: string[] = []
  for (let i = 0; i < 3; i++) {
    const c = await testPrisma.contact.create({ data: { organizationId: orgId, email: `c${i}@x.io` } })
    ids.push(c.id)
    await subscribeToList(orgId, c.id, list.id)
  }
  await unsubscribeFromList(orgId, ids[0], list.id)
  const lists = await listLists(orgId)
  expect(lists).toMatchObject([{ slug: 'news', subscribed: 2, unsubscribed: 1 }])
  const first = await listMembers(orgId, list.id, { limit: 2 })
  expect(first.items).toHaveLength(2)
  expect(first.items[0].contact.email).toMatch(/@x\.io$/)
  const second = await listMembers(orgId, list.id, { limit: 2, cursor: first.nextCursor! })
  expect(second.items).toHaveLength(1)
  expect(second.nextCursor).toBeNull()
  const other = await createTestOrg({ slug: 'other', email: 'o@example.com' })
  expect((await listMembers(other.org.id, list.id, { cursor: first.nextCursor! })).items).toEqual([])
})

test('resubscribeToList flips an unsubscribed membership back', async () => {
  const list = await createList(orgId, { name: 'News' })
  const contact = await testPrisma.contact.create({ data: { organizationId: orgId, email: 'a@x.io' } })
  await subscribeToList(orgId, contact.id, list.id)
  await unsubscribeFromList(orgId, contact.id, list.id)
  await resubscribeToList(orgId, contact.id, list.id)
  const m = await testPrisma.listMembership.findUniqueOrThrow({ where: { contactId_listId: { contactId: contact.id, listId: list.id } } })
  expect(m.status).toBe('subscribed')
  expect(m.unsubscribedAt).toBeNull()
})

test('resubscribeToList refuses a contact from another organization', async () => {
  const list = await createList(orgId, { name: 'News' })
  const other = await createTestOrg({ slug: 'other', email: 'o@example.com' })
  const contact = await testPrisma.contact.create({ data: { organizationId: other.org.id, email: 'a@x.io' } })
  await resubscribeToList(orgId, contact.id, list.id)
  expect(await testPrisma.listMembership.findUnique({ where: { contactId_listId: { contactId: contact.id, listId: list.id } } })).toBeNull()
})
