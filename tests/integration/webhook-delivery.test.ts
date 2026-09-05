import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { MemoryQueue } from '@/lib/queue/memory'
import { createEndpoint } from '@/lib/webhooks/endpoints'
import { recordWebhookEvent } from '@/lib/webhooks/events'
import {
  deliverWebhook,
  expireAbandonedDeliveries,
  failDelivery,
  redeliver,
  resumeStuckDeliveries,
  ABANDONED_DELIVERY_MS,
  MAX_ENDPOINT_FAILURES,
  MAX_RESPONSE_BODY,
  DELIVERY_RETRY_LIMIT,
  STUCK_DELIVERY_MS,
} from '@/lib/webhooks/delivery'
import { verifySignature } from '@/lib/webhooks/signature'
import { handleWebhookDeliver } from '@/worker/handlers/webhook-deliver'

beforeEach(resetDatabase)
afterEach(() => vi.unstubAllGlobals())

type Call = { url: string; body: string; headers: Record<string, string> }

function recorder(status: number, body: string | null = 'ok') {
  const calls: Call[] = []
  const fn = (async (url: string | URL, init?: RequestInit) => {
    const headers = Object.fromEntries(new Headers(init?.headers).entries())
    calls.push({ url: String(url), body: String(init?.body ?? ''), headers })
    return new Response(body, { status })
  }) as unknown as typeof globalThis.fetch
  return { calls, fn }
}

async function seedDelivery(slug: string, events = ['message.bounce' as const]) {
  const f = await createCampaignFixture({ contacts: 0, slug })
  const q = new MemoryQueue()
  const { endpoint, secret } = await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events })
  const [deliveryId] = await recordWebhookEvent(f.orgId, events[0], { messageId: 'm1' }, { queue: q })
  return { f, q, endpoint, secret, deliveryId }
}

test('a 2xx marks the delivery delivered and sends a verifiable signature', async () => {
  const { endpoint, secret, deliveryId } = await seedDelivery('whd-a')
  const http = recorder(200)
  expect(await deliverWebhook(deliveryId, { fetch: http.fn })).toBe('delivered')

  expect(http.calls).toHaveLength(1)
  const call = http.calls[0]
  expect(call.url).toBe('https://hook.test/in')
  expect(call.headers['ravn-event']).toBe('message.bounce')
  expect(call.headers['ravn-delivery']).toBe(deliveryId)
  expect(call.headers['content-type']).toContain('application/json')
  expect(verifySignature(secret, call.body, call.headers['ravn-signature'])).toBe(true)
  expect(JSON.parse(call.body).data).toEqual({ messageId: 'm1' })

  const row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
  expect(row.state).toBe('delivered')
  expect(row.attempts).toBe(1)
  expect(row.responseStatus).toBe(200)
  expect(row.deliveredAt).not.toBeNull()
  expect((await testPrisma.webhookEndpoint.findUniqueOrThrow({ where: { id: endpoint.id } })).failureCount).toBe(0)
})

test('a 500 throws so the queue retries, and the row stays pending with the attempt counted', async () => {
  const { deliveryId } = await seedDelivery('whd-b')
  const http = recorder(500, 'nope')
  await expect(deliverWebhook(deliveryId, { fetch: http.fn })).rejects.toThrow()
  const row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
  expect(row.state).toBe('pending')
  expect(row.attempts).toBe(1)
  expect(row.responseStatus).toBe(500)
  expect(row.responseBody).toBe('nope')
})

test('a transport error is recorded and retried', async () => {
  const { deliveryId } = await seedDelivery('whd-c')
  const failing = (async () => {
    throw new Error('connect ECONNREFUSED')
  }) as unknown as typeof globalThis.fetch
  await expect(deliverWebhook(deliveryId, { fetch: failing })).rejects.toThrow()
  const row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
  expect(row.state).toBe('pending')
  expect(row.error).toContain('ECONNREFUSED')
  expect(row.responseStatus).toBeNull()
})

test('the response body is truncated', async () => {
  const { deliveryId } = await seedDelivery('whd-d')
  const http = recorder(500, 'x'.repeat(MAX_RESPONSE_BODY + 500))
  await expect(deliverWebhook(deliveryId, { fetch: http.fn })).rejects.toThrow()
  const row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
  expect(row.responseBody!.length).toBe(MAX_RESPONSE_BODY)
})

test('a delivery that is not pending, or whose endpoint is disabled, is skipped without an HTTP call', async () => {
  const { endpoint, deliveryId } = await seedDelivery('whd-e')
  await testPrisma.webhookDelivery.update({ where: { id: deliveryId }, data: { state: 'delivered' } })
  const first = recorder(200)
  expect(await deliverWebhook(deliveryId, { fetch: first.fn })).toBe('skipped')
  expect(first.calls).toHaveLength(0)

  await testPrisma.webhookDelivery.update({ where: { id: deliveryId }, data: { state: 'pending' } })
  await testPrisma.webhookEndpoint.update({ where: { id: endpoint.id }, data: { state: 'disabled' } })
  const second = recorder(200)
  expect(await deliverWebhook(deliveryId, { fetch: second.fn })).toBe('skipped')
  expect(second.calls).toHaveLength(0)

  // A delivery whose endpoint is disabled must reach a terminal state, not stay pending forever.
  const row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
  expect(row.state).toBe('failed')
  expect(row.error).toBe('endpoint_disabled')
})

test('a delivery finished by a concurrent attempt while this one was in flight is skipped, not resurrected', async () => {
  const { deliveryId } = await seedDelivery('whd-race')
  const http = (async () => {
    // Simulate another job completing this same delivery while our HTTP call is still in flight.
    await testPrisma.webhookDelivery.update({ where: { id: deliveryId }, data: { state: 'delivered', deliveredAt: new Date() } })
    return new Response('ok', { status: 200 })
  }) as unknown as typeof globalThis.fetch
  expect(await deliverWebhook(deliveryId, { fetch: http })).toBe('skipped')
  const row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
  expect(row.state).toBe('delivered')
  expect(row.attempts).toBe(0)
})

test('exhausted retries fail the delivery, and enough failures disable the endpoint', async () => {
  const { f, endpoint } = await seedDelivery('whd-f')
  const q = new MemoryQueue()
  for (let i = 0; i < MAX_ENDPOINT_FAILURES; i++) {
    const [id] = await recordWebhookEvent(f.orgId, 'message.bounce', { n: i }, { queue: q })
    const http = recorder(500)
    await expect(deliverWebhook(id, { fetch: http.fn })).rejects.toThrow()
    await testPrisma.webhookDelivery.update({ where: { id }, data: { attempts: 6 } })
    await failDelivery(id, 'exhausted')
    const row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id } })
    expect(row.state).toBe('failed')
  }
  const after = await testPrisma.webhookEndpoint.findUniqueOrThrow({ where: { id: endpoint.id } })
  expect(after.state).toBe('disabled')
  expect(after.failureCount).toBeGreaterThanOrEqual(MAX_ENDPOINT_FAILURES)
  expect(after.disabledAt).not.toBeNull()
})

test('a success clears an endpoint that had failed a few times', async () => {
  const { endpoint, deliveryId } = await seedDelivery('whd-g')
  await testPrisma.webhookEndpoint.update({ where: { id: endpoint.id }, data: { failureCount: 3, lastError: 'boom' } })
  // A 204 response must have a null body per the Fetch spec (WHATWG "null body status"); a non-null body throws in the Response constructor.
  const http = recorder(204, null)
  expect(await deliverWebhook(deliveryId, { fetch: http.fn })).toBe('delivered')
  const after = await testPrisma.webhookEndpoint.findUniqueOrThrow({ where: { id: endpoint.id } })
  expect(after.failureCount).toBe(0)
  expect(after.lastError).toBeNull()
})

test('redelivery creates a new pending row with the same payload and leaves the original', async () => {
  const { f, deliveryId } = await seedDelivery('whd-h')
  const http = recorder(500)
  await expect(deliverWebhook(deliveryId, { fetch: http.fn })).rejects.toThrow()
  await failDelivery(deliveryId, 'exhausted')
  const q = new MemoryQueue()
  const newId = await redeliver(f.orgId, deliveryId, { queue: q })
  expect(newId).not.toBe(deliveryId)

  const original = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
  const copy = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: newId } })
  expect(original.attempts).toBe(1)
  expect(copy.state).toBe('pending')
  expect(copy.attempts).toBe(0)
  expect(copy.eventType).toBe(original.eventType)
  expect((copy.payload as Record<string, unknown>).data).toEqual((original.payload as Record<string, unknown>).data)
  // The copy's body must carry its own id, not the original's, or a receiver deduping by id would drop it.
  expect((copy.payload as Record<string, unknown>).id).toBe(newId)
  expect((original.payload as Record<string, unknown>).id).toBe(deliveryId)
  expect(q.jobs.some((j) => j.name === 'webhook.deliver' && (j.data as { deliveryId: string }).deliveryId === newId)).toBe(true)
})

test('redelivery refuses another organization', async () => {
  const { deliveryId } = await seedDelivery('whd-i')
  const other = await createCampaignFixture({ contacts: 0, slug: 'whd-j' })
  await expect(redeliver(other.orgId, deliveryId, { queue: new MemoryQueue() })).rejects.toThrow()
})

// The button is hidden for a pending row, so this covers the forged-form case.
test('redelivery refuses a delivery that is still pending', async () => {
  const { f, deliveryId } = await seedDelivery('whd-pending-redeliver')
  await expect(redeliver(f.orgId, deliveryId, { queue: new MemoryQueue() })).rejects.toThrow()
  expect(await testPrisma.webhookDelivery.count({ where: { organizationId: f.orgId } })).toBe(1)
})

test('redelivery refuses a delivery whose endpoint is no longer active', async () => {
  const { f, endpoint, deliveryId } = await seedDelivery('whd-disabled-redeliver')
  await testPrisma.webhookDelivery.update({ where: { id: deliveryId }, data: { state: 'failed' } })
  await testPrisma.webhookEndpoint.update({ where: { id: endpoint.id }, data: { state: 'disabled' } })
  await expect(redeliver(f.orgId, deliveryId, { queue: new MemoryQueue() })).rejects.toThrow()
})

test('resumeStuckDeliveries re-enqueues only pending deliveries past the threshold with an active endpoint', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whd-k' })
  const { endpoint: activeEndpoint } = await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['message.bounce'] })
  const { endpoint: disabledEndpoint } = await createEndpoint(f.orgId, { url: 'https://hook.test/other', description: null, events: ['message.bounce'] })
  await testPrisma.webhookEndpoint.update({ where: { id: disabledEndpoint.id }, data: { state: 'disabled' } })

  const old = new Date(Date.now() - STUCK_DELIVERY_MS - 1000)
  const recent = new Date(Date.now() - 1000)

  const mk = (endpointId: string, state: 'pending' | 'delivered', createdAt: Date, extra: { attempts?: number; enqueuedAt?: Date } = {}) =>
    testPrisma.webhookDelivery.create({
      data: { organizationId: f.orgId, endpointId, eventType: 'message.bounce', payload: { data: {} }, state, createdAt, attempts: extra.attempts ?? 0, enqueuedAt: extra.enqueuedAt ?? null },
    })

  const stuck = await mk(activeEndpoint.id, 'pending', old)
  const fresh = await mk(activeEndpoint.id, 'pending', recent)
  const stuckButDisabled = await mk(disabledEndpoint.id, 'pending', old)
  const stuckButDelivered = await mk(activeEndpoint.id, 'delivered', old)
  // Already attempted at least once: singletonKey does not dedupe under this queue's standard policy, so a
  // job for this delivery may already be in flight. Resweeping it would run a second live attempt.
  const stuckButAlreadyAttempted = await mk(activeEndpoint.id, 'pending', old, { attempts: 1, enqueuedAt: old })

  const queue = new MemoryQueue()
  expect(await resumeStuckDeliveries(f.orgId, queue)).toBe(1)

  const jobs = queue.jobs.filter((j) => j.name === 'webhook.deliver')
  expect(jobs).toHaveLength(1)
  expect((jobs[0].data as { deliveryId: string }).deliveryId).toBe(stuck.id)
  expect(jobs[0].options).toMatchObject({ retryLimit: DELIVERY_RETRY_LIMIT, retryDelaySeconds: 60, singletonKey: stuck.id })
  // Stamped on the way out, so a second sweep before the job runs does not enqueue it again.
  expect((await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: stuck.id } })).enqueuedAt).not.toBeNull()
  expect(await resumeStuckDeliveries(f.orgId, queue)).toBe(0)

  const enqueuedIds = jobs.map((j) => (j.data as { deliveryId: string }).deliveryId)
  expect(enqueuedIds).not.toContain(fresh.id)
  expect(enqueuedIds).not.toContain(stuckButDisabled.id)
  expect(enqueuedIds).not.toContain(stuckButDelivered.id)
  expect(enqueuedIds).not.toContain(stuckButAlreadyAttempted.id)
})

// The point of enqueuedAt: a backlogged queue leaves a row old, pending and at zero attempts with a perfectly
// live job of its own, and re-enqueueing it would POST the same event twice.
test('a delivery that was enqueued is left alone even when it is old and unattempted', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whd-backlogged' })
  const { endpoint } = await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['message.bounce'] })
  const old = new Date(Date.now() - STUCK_DELIVERY_MS - 1000)
  const backlogged = await testPrisma.webhookDelivery.create({
    data: { organizationId: f.orgId, endpointId: endpoint.id, eventType: 'message.bounce', payload: { data: {} }, state: 'pending', createdAt: old, attempts: 0, enqueuedAt: old },
  })

  const queue = new MemoryQueue()
  expect(await resumeStuckDeliveries(f.orgId, queue)).toBe(0)
  expect(queue.jobs).toHaveLength(0)
  expect((await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: backlogged.id } })).state).toBe('pending')
})

test('recordWebhookEvent stamps enqueuedAt so its rows are never swept', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whd-stamped' })
  await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['message.bounce'] })
  const [id] = await recordWebhookEvent(f.orgId, 'message.bounce', {}, { queue: new MemoryQueue() })
  const row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id } })
  expect(row.enqueuedAt).not.toBeNull()
  await testPrisma.webhookDelivery.update({ where: { id }, data: { createdAt: new Date(Date.now() - STUCK_DELIVERY_MS - 1000) } })
  expect(await resumeStuckDeliveries(f.orgId, new MemoryQueue())).toBe(0)
})

// The row the sweep deliberately skips must still reach a terminal state, or an attempted delivery whose
// queue lineage died leaks as pending for ever.
test('a pending delivery that outlived its retry budget is failed rather than re-sent', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'whd-expire' })
  const { endpoint } = await createEndpoint(f.orgId, { url: 'https://hook.test/in', description: null, events: ['message.bounce'] })
  const old = new Date(Date.now() - ABANDONED_DELIVERY_MS - 1000)
  const mk = (state: 'pending' | 'delivered', createdAt: Date, attempts: number, enqueuedAt: Date | null) =>
    testPrisma.webhookDelivery.create({
      data: { organizationId: f.orgId, endpointId: endpoint.id, eventType: 'message.bounce', payload: { data: {} }, state, createdAt, attempts, enqueuedAt },
    })

  const abandoned = await mk('pending', old, 3, old)
  const stillRetrying = await mk('pending', new Date(Date.now() - STUCK_DELIVERY_MS - 1000), 3, new Date())
  // The gap this sweep exists to close: enqueued, then the lineage died before recording a single attempt, so
  // resumeStuckDeliveries skips it (enqueuedAt is set) and an attempts-based rule would skip it too.
  const diedBeforeFirstAttempt = await mk('pending', old, 0, old)
  const neverEnqueued = await mk('pending', old, 0, null)
  const justResumed = await mk('pending', old, 0, new Date())
  const alreadyDelivered = await mk('delivered', old, 3, old)

  expect(await expireAbandonedDeliveries(f.orgId)).toBe(3)

  const state = async (id: string) => (await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id } })).state
  expect(await state(abandoned.id)).toBe('failed')
  expect(await state(diedBeforeFirstAttempt.id)).toBe('failed')
  expect(await state(neverEnqueued.id)).toBe('failed')
  expect(await state(stillRetrying.id)).toBe('pending')
  expect(await state(alreadyDelivered.id)).toBe('delivered')
  // Re-enqueued by the stuck sweep moments ago: its retry envelope starts again, so this pass must leave it.
  expect(await state(justResumed.id)).toBe('pending')

  const other = await createCampaignFixture({ contacts: 0, slug: 'whd-expire-other' })
  expect(await expireAbandonedDeliveries(other.orgId)).toBe(0)
})

test('handleWebhookDeliver rethrows below the retry limit and fails the delivery once attempts reach it', async () => {
  const { deliveryId } = await seedDelivery('whd-handler')
  const http = recorder(500)
  vi.stubGlobal('fetch', http.fn)

  await expect(handleWebhookDeliver({ deliveryId })).rejects.toThrow()
  let row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
  expect(row.state).toBe('pending')
  expect(row.attempts).toBe(1)

  // Put attempts one below the limit so this call's own increment lands exactly on it, catching a handler
  // that used `>` instead of `>=` (which would rethrow here instead of resolving after failing the delivery).
  await testPrisma.webhookDelivery.update({ where: { id: deliveryId }, data: { attempts: DELIVERY_RETRY_LIMIT - 1 } })
  await expect(handleWebhookDeliver({ deliveryId })).resolves.toBeUndefined()
  row = await testPrisma.webhookDelivery.findUniqueOrThrow({ where: { id: deliveryId } })
  expect(row.state).toBe('failed')
  expect(row.attempts).toBe(DELIVERY_RETRY_LIMIT)
})
