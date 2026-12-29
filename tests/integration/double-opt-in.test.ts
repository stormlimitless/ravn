import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { MemoryQueue } from '@/lib/queue/memory'
import { confirmSubscription, describeConfirmation, requestSubscription, signConfirmToken, verifyConfirmToken } from '@/lib/contacts/double-opt-in'
import { subscribeToList } from '@/lib/contacts/memberships'
import { unsubscribeContact } from '@/lib/contacts/contacts'
import { GET, POST } from '@/app/confirm/[token]/route'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
let queue: MemoryQueue
let contactId: string

beforeEach(async () => {
  await resetDatabase()
  f = await createCampaignFixture({ contacts: 1 })
  contactId = f.contactIds[0]
  queue = new MemoryQueue()
  await testPrisma.list.update({ where: { id: f.listId }, data: { doubleOptIn: true } })
  await testPrisma.listMembership.deleteMany({ where: { listId: f.listId } })
})

const membership = () => testPrisma.listMembership.findUniqueOrThrow({ where: { contactId_listId: { contactId, listId: f.listId } } })

test('a form signup on a double opt-in list waits for confirmation and sends the link', async () => {
  expect(await requestSubscription(f.orgId, contactId, f.listId, { queue })).toBe('pending')
  expect((await membership()).status).toBe('pending')
  const message = await testPrisma.message.findFirstOrThrow({ where: { organizationId: f.orgId } })
  expect(message).toMatchObject({ to: ['c0@x.io'], subject: 'Confirm your subscription to News', tags: ['confirmation'] })
  const token = message.html.match(/\/confirm\/([A-Za-z0-9_-]+)/)![1]
  expect(verifyConfirmToken(token)).toEqual({ contactId, listId: f.listId })
  expect(queue.take('email.send')).toEqual([{ messageId: message.id }])
})

test('confirming subscribes once; a tampered token does nothing', async () => {
  await requestSubscription(f.orgId, contactId, f.listId, { queue })
  const token = signConfirmToken({ contactId, listId: f.listId })
  expect(verifyConfirmToken(`${token}x`)).toBeNull()
  expect(await confirmSubscription(`${token.slice(0, -2)}AA`)).toEqual({ ok: false })
  expect(await confirmSubscription(token)).toEqual({ ok: true, listName: 'News' })
  expect((await membership()).status).toBe('subscribed')
  expect(await confirmSubscription(token)).toEqual({ ok: true, listName: 'News' })
})

test('the confirm page only confirms on POST, so a link scanner cannot', async () => {
  await requestSubscription(f.orgId, contactId, f.listId, { queue })
  const token = signConfirmToken({ contactId, listId: f.listId })
  const params = { params: Promise.resolve({ token }) }
  const get = await GET(new Request('http://x'), params)
  expect(await get.text()).toContain('Yes, subscribe me')
  expect((await membership()).status).toBe('pending')
  expect((await POST(new Request('http://x', { method: 'POST' }), params)).status).toBe(200)
  expect((await membership()).status).toBe('subscribed')
  expect((await GET(new Request('http://x'), { params: Promise.resolve({ token: 'bad' }) })).status).toBe(404)
  expect(await describeConfirmation('bad')).toEqual({ ok: false })
})

test('unsubscribing everywhere cancels a pending confirmation', async () => {
  await requestSubscription(f.orgId, contactId, f.listId, { queue })
  await unsubscribeContact(f.orgId, contactId)
  expect((await membership()).status).toBe('unsubscribed')
  expect(await confirmSubscription(signConfirmToken({ contactId, listId: f.listId }))).toEqual({ ok: false })
})

test('someone who unsubscribed can come back through a confirmed signup', async () => {
  await testPrisma.listMembership.create({ data: { organizationId: f.orgId, contactId, listId: f.listId, status: 'unsubscribed', unsubscribedAt: new Date() } })
  expect(await requestSubscription(f.orgId, contactId, f.listId, { queue })).toBe('pending')
  await confirmSubscription(signConfirmToken({ contactId, listId: f.listId }))
  expect(await membership()).toMatchObject({ status: 'subscribed', unsubscribedAt: null })
})

test('the API promotes a pending member, and a single opt-in list subscribes at once', async () => {
  await requestSubscription(f.orgId, contactId, f.listId, { queue })
  expect(await subscribeToList(f.orgId, contactId, f.listId)).toBe('subscribed')
  expect((await membership()).status).toBe('subscribed')

  const other = await testPrisma.list.create({ data: { organizationId: f.orgId, name: 'Plain', slug: 'plain' } })
  expect(await requestSubscription(f.orgId, contactId, other.id, { queue })).toBe('subscribed')
})

test('an unverified signup cannot undo an unsubscribe, even through a later API call', async () => {
  await testPrisma.listMembership.create({ data: { organizationId: f.orgId, contactId, listId: f.listId, status: 'unsubscribed', unsubscribedAt: new Date() } })
  expect(await requestSubscription(f.orgId, contactId, f.listId, { queue })).toBe('pending')
  expect((await membership()).status).toBe('unsubscribed')
  expect(await subscribeToList(f.orgId, contactId, f.listId)).toBe('previously_unsubscribed')
  expect((await membership()).status).toBe('unsubscribed')
})

test('repeated signups send one confirmation a day', async () => {
  await requestSubscription(f.orgId, contactId, f.listId, { queue })
  await requestSubscription(f.orgId, contactId, f.listId, { queue })
  expect(await testPrisma.message.count({ where: { tags: { has: 'confirmation' } } })).toBe(1)
  await testPrisma.listMembership.update({ where: { contactId_listId: { contactId, listId: f.listId } }, data: { confirmationSentAt: new Date(Date.now() - 2 * 86_400_000) } })
  await requestSubscription(f.orgId, contactId, f.listId, { queue })
  expect(await testPrisma.message.count({ where: { tags: { has: 'confirmation' } } })).toBe(2)
})

test('a confirmation link expires after a week', async () => {
  await requestSubscription(f.orgId, contactId, f.listId, { queue })
  const old = signConfirmToken({ contactId, listId: f.listId }, new Date(Date.now() - 8 * 86_400_000))
  expect(await confirmSubscription(old)).toEqual({ ok: false })
  expect((await membership()).status).toBe('pending')
})

test('confirming brings an inactive contact back', async () => {
  await requestSubscription(f.orgId, contactId, f.listId, { queue })
  await testPrisma.contact.update({ where: { id: contactId }, data: { status: 'inactive' } })
  await confirmSubscription(signConfirmToken({ contactId, listId: f.listId }))
  expect((await testPrisma.contact.findUniqueOrThrow({ where: { id: contactId } })).status).toBe('active')
})

test('a list name is a variable in the confirmation, never template source', async () => {
  await testPrisma.list.update({ where: { id: f.listId }, data: { name: 'Deals {{#if}} <b>' } })
  expect(await requestSubscription(f.orgId, contactId, f.listId, { queue })).toBe('pending')
  const message = await testPrisma.message.findFirstOrThrow({ where: { tags: { has: 'confirmation' } } })
  expect(message.subject).toBe('Confirm your subscription to Deals {{#if}} <b>')
  expect(message.html).toContain('Deals {{#if}} &lt;b&gt;')
})
