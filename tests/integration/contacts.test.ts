import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createList } from '@/lib/contacts/lists'
import { addEmailToList, deleteContact, getContact, listContacts, unsubscribeContact, updateContactTags, upsertContact } from '@/lib/contacts/contacts'

let orgId: string

beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
  await createList(orgId, { name: 'News' })
  await createList(orgId, { name: 'VIP' })
})

test('upsert lower-cases email, merges attributes, unions tags and subscribes to lists', async () => {
  const first = await upsertContact(orgId, { email: 'Ola@Example.com', firstName: 'Ola', attributes: { plan: 'free', seats: 1 }, tags: ['a'], lists: ['news'], source: 'manual' })
  expect(first.created).toBe(true)
  expect(first.contact.email).toBe('ola@example.com')
  expect(first.contact.source).toBe('manual')
  const second = await upsertContact(orgId, { email: 'ola@example.com', lastName: 'Nordmann', attributes: { plan: 'pro' }, tags: ['b', 'a'], lists: ['vip'] })
  expect(second.created).toBe(false)
  expect(second.contact).toMatchObject({ firstName: 'Ola', lastName: 'Nordmann', attributes: { plan: 'pro', seats: 1 }, tags: ['a', 'b'], source: 'manual' })
  const detail = await getContact(orgId, second.contact.id)
  expect(detail?.memberships.map((m) => m.list.slug).sort()).toEqual(['news', 'vip'])
  await expect(upsertContact(orgId, { email: 'x@x.io', lists: ['nope'] })).rejects.toMatchObject({ code: 'list_not_found' })
  expect(await testPrisma.contact.count()).toBe(1)
})

test('upsert never flips an unsubscribed membership back', async () => {
  const { contact } = await upsertContact(orgId, { email: 'a@x.io', lists: ['news'] })
  expect(await unsubscribeContact(orgId, contact.id, { listSlug: 'news' })).toBe('ok')
  await upsertContact(orgId, { email: 'a@x.io', lists: ['news'] })
  const detail = await getContact(orgId, contact.id)
  expect(detail?.memberships[0].status).toBe('unsubscribed')
  expect(await unsubscribeContact(orgId, contact.id, { listSlug: 'nope' })).toBe('list_not_found')
  await upsertContact(orgId, { email: 'a@x.io', lists: ['vip'] })
  expect(await unsubscribeContact(orgId, contact.id)).toBe('ok')
  expect((await getContact(orgId, contact.id))?.status).toBe('unsubscribed')
  const memberships = (await getContact(orgId, contact.id))?.memberships ?? []
  expect(memberships).toHaveLength(2)
  expect(memberships.every((m) => m.status === 'unsubscribed')).toBe(true)
  expect(await unsubscribeContact(orgId, 'missing')).toBe('not_found')
})

test('list filters by email, prefix, tag, list and status with cursor pagination', async () => {
  await upsertContact(orgId, { email: 'a@x.io', tags: ['vip'], lists: ['news'] })
  await upsertContact(orgId, { email: 'ab@x.io', lists: ['vip'] })
  await upsertContact(orgId, { email: 'c@y.io' })
  await unsubscribeContact(orgId, (await listContacts(orgId, { email: 'c@y.io' })).items[0].id)
  expect((await listContacts(orgId, { email: 'A@x.io' })).items.map((c) => c.email)).toEqual(['a@x.io'])
  expect((await listContacts(orgId, { search: 'a' })).items).toHaveLength(2)
  expect((await listContacts(orgId, { tag: 'vip' })).items.map((c) => c.email)).toEqual(['a@x.io'])
  expect((await listContacts(orgId, { list: 'vip' })).items.map((c) => c.email)).toEqual(['ab@x.io'])
  expect((await listContacts(orgId, { status: 'unsubscribed' })).items.map((c) => c.email)).toEqual(['c@y.io'])
  const page = await listContacts(orgId, { limit: 2 })
  expect(page.items).toHaveLength(2)
  const rest = await listContacts(orgId, { limit: 2, cursor: page.nextCursor! })
  expect(rest.items).toHaveLength(1)
  const other = await createTestOrg({ slug: 'other', email: 'o@example.com' })
  expect((await listContacts(other.org.id, { cursor: page.nextCursor! })).items).toEqual([])
  expect(await getContact(other.org.id, page.items[0].id)).toBeNull()
})

test('tags update, delete and addEmailToList outcomes', async () => {
  const { contact } = await upsertContact(orgId, { email: 'a@x.io' })
  expect(await updateContactTags(orgId, contact.id, ['x', 'x', 'y'])).toBe(true)
  expect((await getContact(orgId, contact.id))?.tags).toEqual(['x', 'y'])
  expect(await addEmailToList(orgId, 'nope', 'b@x.io')).toBeNull()
  const added = await addEmailToList(orgId, 'news', 'B@x.io')
  expect(added?.outcome).toBe('subscribed')
  expect(added?.contact.email).toBe('b@x.io')
  expect((await addEmailToList(orgId, 'news', 'b@x.io'))?.outcome).toBe('already_subscribed')
  await unsubscribeContact(orgId, added!.contact.id, { listSlug: 'news' })
  expect((await addEmailToList(orgId, 'news', 'b@x.io'))?.outcome).toBe('previously_unsubscribed')
  const message = await testPrisma.message.create({ data: { organizationId: orgId, to: ['a@x.io'], from: 'x@acme.io', subject: 's', html: 'h', text: 't', contactId: contact.id } })
  expect(await deleteContact(orgId, contact.id)).toBe(true)
  expect(await deleteContact(orgId, contact.id)).toBe(false)
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: message.id } })).contactId).toBeNull()
})
