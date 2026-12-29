import { readFileSync } from 'node:fs'
import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { handleSesEvent } from '@/worker/handlers/ses-event'

let orgId: string
const fixture = (name: string, messageId: string) => readFileSync(new URL(`../fixtures/ses-events/${name}.json`, import.meta.url), 'utf8').replace('MESSAGE_ID', messageId)

async function sentMessage(to: string) {
  return testPrisma.message.create({ data: { organizationId: orgId, to: [to], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', state: 'sent', sesMessageId: '0100018-ses-message-id', sentAt: new Date() } })
}

async function ingest(name: string, messageId: string) {
  const raw = await testPrisma.sesEventRaw.create({ data: { organizationId: orgId, body: fixture(name, messageId) } })
  await handleSesEvent({ rawId: raw.id })
  return testPrisma.sesEventRaw.findUniqueOrThrow({ where: { id: raw.id } })
}

beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
})

test('delivery marks delivered and records event', async () => {
  const m = await sentMessage('success@simulator.amazonses.com')
  const raw = await ingest('delivery', m.id)
  expect(raw.processedAt).not.toBeNull()
  const updated = await testPrisma.message.findUniqueOrThrow({ where: { id: m.id }, include: { events: true } })
  expect(updated.state).toBe('delivered')
  expect(updated.deliveredAt).not.toBeNull()
  expect(updated.events.map((e) => e.type)).toEqual(['delivery'])
})

test('permanent bounce suppresses recipient, transient does not', async () => {
  const m = await sentMessage('bounce@simulator.amazonses.com')
  await ingest('bounce-permanent', m.id)
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: m.id } })).state).toBe('bounced')
  const s = await testPrisma.suppression.findUniqueOrThrow({ where: { organizationId_email: { organizationId: orgId, email: 'bounce@simulator.amazonses.com' } } })
  expect(s.reason).toBe('hardBounce')
  expect(s.sourceMessageId).toBe(m.id)

  const m2 = await sentMessage('full@simulator.amazonses.com')
  await ingest('bounce-transient', m2.id)
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: m2.id } })).state).toBe('sent')
  expect(await testPrisma.suppression.count()).toBe(1)
})

test('complaint suppresses with complaint reason and open/click only add events', async () => {
  const m = await sentMessage('complaint@simulator.amazonses.com')
  await ingest('delivery', m.id)
  await ingest('open', m.id)
  await ingest('click', m.id)
  await ingest('complaint', m.id)
  const updated = await testPrisma.message.findUniqueOrThrow({ where: { id: m.id }, include: { events: { orderBy: { occurredAt: 'asc' } } } })
  expect(updated.state).toBe('complained')
  expect(updated.events.map((e) => e.type)).toEqual(['delivery', 'open', 'click', 'complaint'])
  expect((await testPrisma.suppression.findFirstOrThrow()).reason).toBe('complaint')
})

test('delivery after bounce does not regress state', async () => {
  const m = await sentMessage('bounce@simulator.amazonses.com')
  await ingest('bounce-permanent', m.id)
  await ingest('delivery', m.id)
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: m.id } })).state).toBe('bounced')
})

test('reject fails the message; unmatched and unknown events are marked processed', async () => {
  const m = await sentMessage('x@simulator.amazonses.com')
  await ingest('reject', m.id)
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: m.id } })).state).toBe('failed')
  const unmatched = await ingest('delivery', 'does-not-exist')
  expect(unmatched.error).toBe('unmatched')
  expect(unmatched.processedAt).not.toBeNull()
  const raw = await testPrisma.sesEventRaw.create({ data: { organizationId: orgId, body: '{"eventType":"Weird","mail":{"messageId":"x"}}' } })
  await handleSesEvent({ rawId: raw.id })
  expect((await testPrisma.sesEventRaw.findUniqueOrThrow({ where: { id: raw.id } })).error).toBe('unknown_event_type')
})

test('reprocessing an already-processed raw row is a no-op', async () => {
  const m = await sentMessage('bounce@simulator.amazonses.com')
  const raw = await ingest('bounce-permanent', m.id)
  await handleSesEvent({ rawId: raw.id })
  const updated = await testPrisma.message.findUniqueOrThrow({ where: { id: m.id }, include: { events: true } })
  expect(updated.events).toHaveLength(1)
  expect(await testPrisma.suppression.count()).toBe(1)
})

test('falls back to sesMessageId when tag is missing', async () => {
  const m = await sentMessage('success@simulator.amazonses.com')
  const body = fixture('delivery', m.id).replace(/"ravn_message_id": \["[^"]+"\]/, '"other": ["x"]')
  const raw = await testPrisma.sesEventRaw.create({ data: { organizationId: orgId, body } })
  await handleSesEvent({ rawId: raw.id })
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: m.id } })).state).toBe('delivered')
})

test('a click within seconds of delivery is recorded as automated', async () => {
  const m = await sentMessage('reader@example.com')
  await ingest('delivery', m.id)
  const raw = await testPrisma.sesEventRaw.create({ data: { organizationId: orgId, body: fixture('click', m.id).replace('2026-09-04T11:05:00.000Z', '2026-09-04T10:00:05.000Z') } })
  await handleSesEvent({ rawId: raw.id })
  await ingest('click', m.id)
  const clicks = await testPrisma.messageEvent.findMany({ where: { messageId: m.id, type: 'click' }, orderBy: { occurredAt: 'asc' } })
  expect(clicks.map((c) => c.automated)).toEqual([true, false])
})
