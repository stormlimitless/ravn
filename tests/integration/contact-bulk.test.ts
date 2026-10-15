import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createList } from '@/lib/contacts/lists'
import { deleteContacts, getContact, MAX_TAGS, unsubscribeContacts, upsertContact } from '@/lib/contacts/contacts'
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

test('an empty selection touches nothing', async () => {
  expect(await tagContacts(orgId, [], 'vip')).toBe(0)
  expect(await unsubscribeContacts(orgId, [])).toBe(0)
  expect(await deleteContacts(orgId, [])).toBe(0)
  expect(await testPrisma.contact.count({ where: { organizationId: orgId } })).toBe(3)
  expect(await listTags(orgId)).toEqual([{ name: 'vip', count: 1 }])
})

test('a contact already at the tag ceiling is skipped, not pushed over it', async () => {
  const full = Array.from({ length: MAX_TAGS }, (_, i) => `t${i}`)
  await testPrisma.contact.update({ where: { id: ids[1] }, data: { tags: full } })
  // Only the two contacts with room are tagged; the full one keeps exactly its 50.
  expect(await tagContacts(orgId, ids, 'extra')).toBe(2)
  const after = await testPrisma.contact.findMany({ where: { organizationId: orgId }, select: { id: true, tags: true } })
  expect(after.find((c) => c.id === ids[1])?.tags).toEqual(full)
  expect(after.find((c) => c.id === ids[0])?.tags).toContain('extra')

  // A tag it already carries is not a new entry, so a full contact can still be "re-tagged".
  expect(await tagContacts(orgId, [ids[1]], 't0')).toBe(1)
  expect((await testPrisma.contact.findUnique({ where: { id: ids[1] }, select: { tags: true } }))?.tags).toHaveLength(MAX_TAGS)
})
