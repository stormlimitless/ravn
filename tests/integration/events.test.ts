import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createAutomationFixture, sendStep } from '../helpers/automation'
import { upsertContact } from '@/lib/contacts/contacts'
import { listContactEvents, listEvents, recordEvent } from '@/lib/events/events'
import { MemoryQueue } from '@/lib/queue/memory'
import { activateAutomation, createAutomation } from '@/lib/automations/automations'

let orgId: string
beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
})

test('records an event, creating the contact when missing, and replays on idempotency key', async () => {
  const first = await recordEvent(orgId, { email: 'New@X.io', name: 'order.created', properties: { total: 42 }, idempotencyKey: 'ord-1' }, { queue: new MemoryQueue() })
  expect(first.created).toBe(true)
  const contact = await testPrisma.contact.findUniqueOrThrow({ where: { organizationId_email: { organizationId: orgId, email: 'new@x.io' } } })
  expect(contact.source).toBe('api')
  expect(first.event).toMatchObject({ contactId: contact.id, name: 'order.created', properties: { total: 42 } })
  const again = await recordEvent(orgId, { email: 'new@x.io', name: 'order.created', properties: {}, idempotencyKey: 'ord-1' }, { queue: new MemoryQueue() })
  expect(again.created).toBe(false)
  expect(again.event.id).toBe(first.event.id)
  expect(await testPrisma.event.count()).toBe(1)
})

test('a replay whose first attempt started no run fires the trigger; a replay that already started one does not fire again', async () => {
  const af = await createAutomationFixture({ contacts: 1, slug: 'replay' })
  const q = new MemoryQueue()
  const automation = await createAutomation(af.orgId, af.userId, { name: 'Receipt', trigger: { type: 'event', name: 'order.created' }, steps: [sendStep()], reentry: 'once' })
  await activateAutomation(af.orgId, automation.id, { queue: q })
  const contact = await testPrisma.contact.findUniqueOrThrow({ where: { id: af.contactIds[0] } })

  // Simulates a prior attempt that committed the event but crashed (or a queue error) before dispatching triggers.
  const event = await testPrisma.event.create({ data: { organizationId: af.orgId, contactId: contact.id, name: 'order.created', properties: {}, idempotencyKey: 'ord-1', occurredAt: new Date() } })
  expect(await testPrisma.automationRun.count({ where: { eventId: event.id } })).toBe(0)

  const replay1 = await recordEvent(af.orgId, { email: contact.email, name: 'order.created', properties: {}, idempotencyKey: 'ord-1' }, { queue: q })
  expect(replay1.created).toBe(false)
  expect(replay1.event.id).toBe(event.id)
  expect(await testPrisma.automationRun.count({ where: { eventId: event.id } })).toBe(1)

  const replay2 = await recordEvent(af.orgId, { email: contact.email, name: 'order.created', properties: {}, idempotencyKey: 'ord-1' }, { queue: q })
  expect(replay2.created).toBe(false)
  expect(await testPrisma.automationRun.count({ where: { eventId: event.id } })).toBe(1)
})

test('a replay does not open a second sequence for an always automation whose run already finished', async () => {
  const af = await createAutomationFixture({ contacts: 1, slug: 'replay-always' })
  const q = new MemoryQueue()
  const automation = await createAutomation(af.orgId, af.userId, { name: 'Receipt', trigger: { type: 'event', name: 'order.created' }, steps: [sendStep()], reentry: 'always' })
  await activateAutomation(af.orgId, automation.id, { queue: q })
  const contact = await testPrisma.contact.findUniqueOrThrow({ where: { id: af.contactIds[0] } })

  const first = await recordEvent(af.orgId, { email: contact.email, name: 'order.created', properties: {}, idempotencyKey: 'ord-2' }, { queue: q })
  expect(first.created).toBe(true)
  const run = await testPrisma.automationRun.findFirstOrThrow({ where: { eventId: first.event.id } })
  expect(run.sequence).toBe(0)

  // A finished run would otherwise let `always` start sequence 1; the replay must not count as a new trigger.
  await testPrisma.automationRun.update({ where: { id: run.id }, data: { state: 'completed', finishedAt: new Date() } })
  await recordEvent(af.orgId, { email: contact.email, name: 'order.created', properties: {}, idempotencyKey: 'ord-2' }, { queue: q })
  expect(await testPrisma.automationRun.count({ where: { automationId: automation.id, contactId: contact.id } })).toBe(1)
})

test('does not alter an existing contact and honours occurredAt', async () => {
  const { contact } = await upsertContact(orgId, { email: 'a@x.io', firstName: 'Ola', tags: ['vip'], source: 'manual' })
  const at = new Date('2026-09-01T10:00:00Z')
  const { event } = await recordEvent(orgId, { email: 'a@x.io', name: 'login', properties: {}, occurredAt: at }, { queue: new MemoryQueue() })
  expect(event.occurredAt).toEqual(at)
  const unchanged = await testPrisma.contact.findUniqueOrThrow({ where: { id: contact.id } })
  expect(unchanged).toMatchObject({ firstName: 'Ola', tags: ['vip'], source: 'manual' })
  expect(await testPrisma.contact.count()).toBe(1)
})

test('lists with filters, cursor pagination and tenant scoping', async () => {
  for (const [email, name, day] of [['a@x.io', 'order.created', 1], ['a@x.io', 'login', 2], ['b@x.io', 'order.created', 3]] as const) {
    await recordEvent(orgId, { email, name, properties: {}, occurredAt: new Date(`2026-09-0${day}T00:00:00Z`) }, { queue: new MemoryQueue() })
  }
  expect((await listEvents(orgId, { name: 'order.created' })).items).toHaveLength(2)
  expect((await listEvents(orgId, { email: 'A@x.io' })).items.map((e) => e.name)).toEqual(['login', 'order.created'])
  expect((await listEvents(orgId, { since: new Date('2026-09-02T00:00:00Z') })).items).toHaveLength(2)
  const page = await listEvents(orgId, { limit: 2 })
  expect(page.items).toHaveLength(2)
  expect(page.items[0].contact.email).toBe('b@x.io')
  const rest = await listEvents(orgId, { limit: 2, cursor: page.nextCursor! })
  expect(rest.items).toHaveLength(1)
  expect(rest.nextCursor).toBeNull()
  const other = await createTestOrg({ slug: 'other', email: 'o@example.com' })
  expect((await listEvents(other.org.id)).items).toEqual([])
  expect((await listEvents(other.org.id, { cursor: page.nextCursor! })).items).toEqual([])
  const contact = await testPrisma.contact.findUniqueOrThrow({ where: { organizationId_email: { organizationId: orgId, email: 'a@x.io' } } })
  expect((await listContactEvents(orgId, contact.id)).map((e) => e.name)).toEqual(['login', 'order.created'])
  expect(await listContactEvents(other.org.id, contact.id)).toEqual([])
})
