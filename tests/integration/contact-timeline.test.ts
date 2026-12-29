import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { contactTimeline } from '@/lib/contacts/timeline'
import { updateContactProfile } from '@/lib/contacts/contacts'

beforeEach(resetDatabase)

const at = (minutes: number) => new Date(Date.UTC(2026, 8, 1, 12, minutes))

test('merges sends, opens, clicks, lists, events and automations newest first', async () => {
  const { org } = await createTestOrg()
  const contact = await testPrisma.contact.create({ data: { organizationId: org.id, email: 'kari@x.io', createdAt: at(0) } })
  const list = await testPrisma.list.create({ data: { organizationId: org.id, name: 'News', slug: 'news' } })
  await testPrisma.listMembership.create({ data: { organizationId: org.id, contactId: contact.id, listId: list.id, status: 'unsubscribed', subscribedAt: at(1), unsubscribedAt: at(9) } })
  const sent = await testPrisma.message.create({ data: { organizationId: org.id, contactId: contact.id, to: ['kari@x.io'], from: 'a@acme.io', subject: 'Hello', html: 'h', text: 't', state: 'delivered', createdAt: at(2) } })
  await testPrisma.message.create({ data: { organizationId: org.id, contactId: contact.id, to: ['kari@x.io'], from: 'a@acme.io', subject: 'Second', html: 'h', text: 't', state: 'delivered', createdAt: at(5) } })
  await testPrisma.messageEvent.createMany({
    data: [
      { messageId: sent.id, type: 'open', payload: {}, occurredAt: at(3) },
      { messageId: sent.id, type: 'open', payload: {}, occurredAt: at(6) },
      { messageId: sent.id, type: 'click', payload: { click: { link: 'https://acme.io/shop' } }, occurredAt: at(4) },
      // A scanner following the link before the reader did is left out.
      { messageId: sent.id, type: 'click', payload: { click: { link: 'https://acme.io/shop' } }, occurredAt: at(2), automated: true },
      { messageId: sent.id, type: 'delivery', payload: {}, occurredAt: at(2) },
    ],
  })
  await testPrisma.event.create({ data: { organizationId: org.id, contactId: contact.id, name: 'order.placed', properties: { total: 40 }, occurredAt: at(7) } })

  const { items, engagement } = await contactTimeline(org.id, contact.id)
  expect(items.map((i) => i.kind)).toEqual(['unsubscribed', 'event', 'opened', 'sent', 'clicked', 'opened', 'sent', 'subscribed', 'created'])
  expect(items.find((i) => i.kind === 'clicked')).toMatchObject({ link: 'https://acme.io/shop', message: { subject: 'Hello' } })
  expect(engagement).toEqual({ received: 2, opened: 1, clicked: 1, lastOpenedAt: at(6), lastClickedAt: at(4) })
})

test('another organization sees nothing', async () => {
  const { org } = await createTestOrg()
  const { org: other } = await createTestOrg({ slug: 'other' })
  const contact = await testPrisma.contact.create({ data: { organizationId: org.id, email: 'kari@x.io' } })
  expect((await contactTimeline(other.id, contact.id)).items).toEqual([])
})

test('a profile update replaces the attribute set and clears blank names', async () => {
  const { org } = await createTestOrg()
  const contact = await testPrisma.contact.create({ data: { organizationId: org.id, email: 'kari@x.io', firstName: 'Kari', lastName: 'Nord', attributes: { plan: 'free', city: 'Oslo' } } })
  expect(await updateContactProfile(org.id, contact.id, { firstName: 'Kari', lastName: '', attributes: { plan: 'pro' } })).toBe(true)
  expect(await testPrisma.contact.findUniqueOrThrow({ where: { id: contact.id } })).toMatchObject({ firstName: 'Kari', lastName: null, attributes: { plan: 'pro' } })
  const { org: other } = await createTestOrg({ slug: 'other' })
  expect(await updateContactProfile(other.id, contact.id, { firstName: 'X', lastName: '', attributes: {} })).toBe(false)
})
