import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createList } from '@/lib/contacts/lists'
import { deleteContacts, getContact, unsubscribeContacts, upsertContact } from '@/lib/contacts/contacts'
import { listTags, tagContacts } from '@/lib/contacts/tags'

let orgId: string
let ids: string[]

beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
  await createList(orgId, { name: 'News' })
  ids = []
  for (const email of ['a@x.io', 'b@x.io', 'c@x.io']) {
    const { contact } = await upsertContact(orgId, { email, tags: email === 'a@x.io' ? ['vip'] : [], lists: ['news'], source: 'manual' })
    ids.push(contact.id)
  }
})

test('tagging in bulk adds the tag once, even to a contact that already has it', async () => {
  expect(await tagContacts(orgId, ids, 'vip')).toBe(3)
  const tagged = await testPrisma.contact.findMany({ where: { organizationId: orgId }, select: { email: true, tags: true }, orderBy: { email: 'asc' } })
  expect(tagged.map((c) => c.tags)).toEqual([['vip'], ['vip'], ['vip']])
  expect(await listTags(orgId)).toEqual([{ name: 'vip', count: 3 }])
})

test('an invalid tag name is rejected before anything is written', async () => {
  await expect(tagContacts(orgId, ids, '  ')).rejects.toMatchObject({ code: 'invalid_name' })
  await expect(tagContacts(orgId, ids, 'x'.repeat(65))).rejects.toMatchObject({ code: 'invalid_name' })
  expect(await listTags(orgId)).toEqual([{ name: 'vip', count: 1 }])
})

test('unsubscribing in bulk also unsubscribes the list memberships', async () => {
  expect(await unsubscribeContacts(orgId, ids.slice(0, 2))).toBe(2)
  const [first, third] = await Promise.all([getContact(orgId, ids[0]), getContact(orgId, ids[2])])
  expect(first?.status).toBe('unsubscribed')
  expect(first?.memberships.map((m) => m.status)).toEqual(['unsubscribed'])
  expect(first?.memberships[0].unsubscribedAt).not.toBeNull()
  // Untouched rows stay exactly as they were.
  expect(third?.status).toBe('active')
  expect(third?.memberships.map((m) => m.status)).toEqual(['subscribed'])
})

test('deleting in bulk removes only the rows asked for', async () => {
  expect(await deleteContacts(orgId, ids.slice(0, 2))).toBe(2)
  expect(await testPrisma.contact.count({ where: { organizationId: orgId } })).toBe(1)
  expect(await getContact(orgId, ids[2])).not.toBeNull()
})

test('bulk operations cannot reach another organization', async () => {
  const other = (await createTestOrg({ slug: 'other', email: 'o@example.com' })).org.id
  expect(await tagContacts(other, ids, 'theirs')).toBe(0)
  expect(await unsubscribeContacts(other, ids)).toBe(0)
  expect(await deleteContacts(other, ids)).toBe(0)
  expect(await testPrisma.contact.count({ where: { organizationId: orgId } })).toBe(3)
  expect((await getContact(orgId, ids[0]))?.status).toBe('active')
  expect(await listTags(orgId)).toEqual([{ name: 'vip', count: 1 }])
})

test('an empty selection is a no-op rather than a full-table update', async () => {
  expect(await tagContacts(orgId, [], 'vip')).toBe(0)
  expect(await unsubscribeContacts(orgId, [])).toBe(0)
  expect(await deleteContacts(orgId, [])).toBe(0)
  expect(await testPrisma.contact.count({ where: { organizationId: orgId } })).toBe(3)
  expect(await listTags(orgId)).toEqual([{ name: 'vip', count: 1 }])
})
