import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { MemoryQueue } from '@/lib/queue/memory'
import { getQueue, setQueue } from '@/lib/queue/queue'
import { createEndpoint } from '@/lib/webhooks/endpoints'
import { recordWebhookEvent } from '@/lib/webhooks/events'

// Spied rather than stubbed, so the assertion is that the emit path never reaches for the queue at all,
// not merely that nothing was enqueued.
vi.mock('@/lib/queue/queue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/queue/queue')>()
  return { ...actual, getQueue: vi.fn(actual.getQueue) }
})

beforeEach(async () => {
  await resetDatabase()
  vi.mocked(getQueue).mockClear()
})
afterEach(() => setQueue(null))

test('fans out to subscribed active endpoints only and enqueues one job each', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whe-a' })
  const q = new MemoryQueue()
  const { endpoint: wanted } = await createEndpoint(f.orgId, { url: 'https://a.test/h', description: null, events: ['message.bounce', 'campaign.sent'] })
  const { endpoint: other } = await createEndpoint(f.orgId, { url: 'https://b.test/h', description: null, events: ['message.delivery'] })
  const { endpoint: disabled } = await createEndpoint(f.orgId, { url: 'https://c.test/h', description: null, events: ['message.bounce'] })
  await testPrisma.webhookEndpoint.update({ where: { id: disabled.id }, data: { state: 'disabled' } })

  const ids = await recordWebhookEvent(f.orgId, 'message.bounce', { messageId: 'm1' }, { queue: q })
  expect(ids).toHaveLength(1)

  const rows = await testPrisma.webhookDelivery.findMany({ where: { organizationId: f.orgId } })
  expect(rows).toHaveLength(1)
  expect(rows[0].endpointId).toBe(wanted.id)
  expect(rows[0].eventType).toBe('message.bounce')
  expect(rows[0].state).toBe('pending')
  expect(rows[0].attempts).toBe(0)
  expect(other.id).not.toBe(rows[0].endpointId)

  expect(q.jobs).toHaveLength(1)
  expect(q.jobs[0].name).toBe('webhook.deliver')
  expect(q.jobs[0].data).toEqual({ deliveryId: rows[0].id })
})

test('the stored payload is the body that will be sent', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whe-b' })
  const q = new MemoryQueue()
  await createEndpoint(f.orgId, { url: 'https://a.test/h', description: null, events: ['campaign.sent'] })
  const [id] = await recordWebhookEvent(f.orgId, 'campaign.sent', { id: 'c1', name: 'Spring' }, { queue: q })
  const row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id } })
  const payload = row.payload as Record<string, unknown>
  expect(payload.id).toBe(id)
  expect(payload.type).toBe('campaign.sent')
  expect(payload.data).toEqual({ id: 'c1', name: 'Spring' })
  expect(typeof payload.createdAt).toBe('string')
})

// A shared singletonKey would let pg-boss dedupe every delivery but one, so each job's options are asserted.
test('each delivery is enqueued with its own singleton key and a retry budget', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whe-opts' })
  const q = new MemoryQueue()
  await createEndpoint(f.orgId, { url: 'https://a.test/h', description: null, events: ['message.bounce'] })
  await createEndpoint(f.orgId, { url: 'https://b.test/h', description: null, events: ['message.bounce'] })

  const ids = await recordWebhookEvent(f.orgId, 'message.bounce', {}, { queue: q })
  expect(ids).toHaveLength(2)
  expect(q.jobs).toHaveLength(2)
  for (const id of ids) {
    const job = q.jobs.find((j) => (j.data as { deliveryId: string }).deliveryId === id)
    expect(job?.options).toMatchObject({ retryLimit: 6, retryDelaySeconds: 60, singletonKey: id })
  }
  expect(new Set(q.jobs.map((j) => j.options?.singletonKey)).size).toBe(2)
})

test('an organization with no subscribed endpoint writes and enqueues nothing', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whe-c' })
  const q = new MemoryQueue()
  await createEndpoint(f.orgId, { url: 'https://a.test/h', description: null, events: ['message.open'] })
  expect(await recordWebhookEvent(f.orgId, 'message.bounce', {}, { queue: q })).toEqual([])
  expect(await testPrisma.webhookDelivery.count()).toBe(0)
  expect(q.jobs).toHaveLength(0)
})

test('another organization is never fanned out to', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whe-d' })
  const other = await createCampaignFixture({ contacts: 0, slug: 'whe-e' })
  const q = new MemoryQueue()
  await createEndpoint(other.orgId, { url: 'https://a.test/h', description: null, events: ['message.bounce'] })
  expect(await recordWebhookEvent(f.orgId, 'message.bounce', {}, { queue: q })).toEqual([])
  expect(await testPrisma.webhookDelivery.count()).toBe(0)
})

test('data may be a sync thunk, evaluated once a subscriber exists', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whe-f' })
  const q = new MemoryQueue()
  await createEndpoint(f.orgId, { url: 'https://a.test/h', description: null, events: ['message.bounce'] })
  let calls = 0
  const [id] = await recordWebhookEvent(f.orgId, 'message.bounce', () => { calls++; return { messageId: 'm1' } }, { queue: q })
  expect(calls).toBe(1)
  const row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id } })
  expect((row.payload as Record<string, unknown>).data).toEqual({ messageId: 'm1' })
})

test('data may be an async thunk, evaluated once a subscriber exists', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whe-g' })
  const q = new MemoryQueue()
  await createEndpoint(f.orgId, { url: 'https://a.test/h', description: null, events: ['message.bounce'] })
  let calls = 0
  const [id] = await recordWebhookEvent(
    f.orgId,
    'message.bounce',
    async () => {
      calls++
      return { messageId: 'm2' }
    },
    { queue: q },
  )
  expect(calls).toBe(1)
  const row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id } })
  expect((row.payload as Record<string, unknown>).data).toEqual({ messageId: 'm2' })
})

test('an event nothing subscribes to never resolves the queue', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whe-lazy-a' })
  const q = new MemoryQueue()
  setQueue(q)
  await createEndpoint(f.orgId, { url: 'https://a.test/h', description: null, events: ['message.open'] })
  expect(await recordWebhookEvent(f.orgId, 'message.bounce', {}, {})).toEqual([])
  expect(getQueue).not.toHaveBeenCalled()
  expect(q.jobs).toHaveLength(0)
})

test('a caller that passes no queue gets the ambient one once an endpoint subscribes', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whe-lazy-b' })
  const q = new MemoryQueue()
  setQueue(q)
  await createEndpoint(f.orgId, { url: 'https://a.test/h', description: null, events: ['message.bounce'] })
  const [id] = await recordWebhookEvent(f.orgId, 'message.bounce', {}, {})
  expect(getQueue).toHaveBeenCalledTimes(1)
  expect(q.take('webhook.deliver')).toEqual([{ deliveryId: id }])
})

test('a thunk is never invoked when no endpoint subscribes', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whe-h' })
  const q = new MemoryQueue()
  await createEndpoint(f.orgId, { url: 'https://a.test/h', description: null, events: ['message.open'] })
  let calls = 0
  expect(await recordWebhookEvent(f.orgId, 'message.bounce', () => { calls++; return { messageId: 'm3' } }, { queue: q })).toEqual([])
  expect(calls).toBe(0)
})
