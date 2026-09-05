import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { signPayload } from './signature'
import { WebhookError } from './endpoints'

export const MAX_ENDPOINT_FAILURES = 20
export const MAX_RESPONSE_BODY = 2048
export const REQUEST_TIMEOUT_MS = 10_000
export const DELIVERY_RETRY_LIMIT = 6
export const STUCK_DELIVERY_MS = 5 * 60_000
// Six attempts off a 60 second backoff base span an hour at the outside; six hours leaves generous room for a slow queue.
export const ABANDONED_DELIVERY_MS = 6 * 60 * 60_000

export type DeliveryDeps = { fetch?: typeof globalThis.fetch }

export async function deliverWebhook(deliveryId: string, deps: DeliveryDeps = {}): Promise<'delivered' | 'skipped'> {
  const delivery = await prisma.webhookDelivery.findUnique({ where: { id: deliveryId }, include: { endpoint: true } })
  if (!delivery || delivery.state !== 'pending') return 'skipped'
  if (delivery.endpoint.state !== 'active') {
    // A disabled endpoint will never take this delivery: fail it now rather than leaving it pending forever
    // (which would also make it sweep-eligible again, and fire arbitrarily late, if the endpoint is re-enabled).
    await prisma.webhookDelivery.updateMany({ where: { id: delivery.id, state: 'pending' }, data: { state: 'failed', error: 'endpoint_disabled' } })
    return 'skipped'
  }

  const body = JSON.stringify(delivery.payload)
  const signature = signPayload(delivery.endpoint.secret, body)
  const send = deps.fetch ?? globalThis.fetch

  let status: number | null = null
  let text = ''
  let transportError: string | null = null
  try {
    const response = await send(delivery.endpoint.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'ravn-event': delivery.eventType,
        'ravn-delivery': delivery.id,
        'ravn-signature': signature,
      },
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    status = response.status
    text = (await response.text()).slice(0, MAX_RESPONSE_BODY)
  } catch (err) {
    transportError = err instanceof Error ? err.message : String(err)
  }

  const ok = status !== null && status >= 200 && status < 300
  // Guarded on state: 'pending' so a duplicate lineage (see resumeStuckDeliveries) can never resurrect a row
  // another job already finished; if nothing matched, this attempt lost the race and is simply skipped.
  const recorded = await prisma.webhookDelivery.updateMany({
    where: { id: delivery.id, state: 'pending' },
    data: {
      attempts: { increment: 1 },
      responseStatus: status,
      responseBody: status === null ? null : text,
      // A status failure has no transport error, and writing null would erase what a previous attempt recorded.
      error: ok ? null : (transportError ?? `status ${status}`),
      ...(ok ? { state: 'delivered' as const, deliveredAt: new Date() } : {}),
    },
  })
  if (recorded.count === 0) return 'skipped'

  if (!ok) throw new Error(`Webhook delivery failed: ${transportError ?? `status ${status}`}`)

  if (delivery.endpoint.failureCount !== 0 || delivery.endpoint.lastError !== null) {
    await prisma.webhookEndpoint.update({ where: { id: delivery.endpointId }, data: { failureCount: 0, lastError: null } })
  }
  return 'delivered'
}

export async function failDelivery(deliveryId: string, error: string): Promise<void> {
  const delivery = await prisma.webhookDelivery.findUnique({ where: { id: deliveryId }, select: { id: true, state: true, endpointId: true } })
  if (!delivery || delivery.state !== 'pending') return
  const failed = await prisma.webhookDelivery.updateMany({ where: { id: delivery.id, state: 'pending' }, data: { state: 'failed', error: error.slice(0, 500) } })
  if (failed.count === 0) return
  const endpoint = await prisma.webhookEndpoint.update({
    where: { id: delivery.endpointId },
    data: { failureCount: { increment: 1 }, lastError: error.slice(0, 500) },
    select: { id: true, failureCount: true, state: true },
  })
  if (endpoint.state === 'active' && endpoint.failureCount >= MAX_ENDPOINT_FAILURES) {
    await prisma.webhookEndpoint.update({ where: { id: endpoint.id }, data: { state: 'disabled', disabledAt: new Date() } })
  }
}

export async function redeliver(organizationId: string, deliveryId: string, deps: { queue: Queue }): Promise<string> {
  const original = await prisma.webhookDelivery.findFirst({ where: { id: deliveryId, organizationId }, include: { endpoint: { select: { state: true } } } })
  if (!original) throw new WebhookError('not_found', 'Webhook delivery not found.')
  // A pending row still has its own job lineage, so copying it now would put two deliveries of one event in flight.
  if (original.state === 'pending') throw new WebhookError('invalid_state', 'This delivery has not finished yet.')
  if (original.endpoint.state !== 'active') throw new WebhookError('endpoint_disabled', 'Webhook endpoint is not active.')
  // The redelivered payload's id must match its own row, not the original's: a receiver that dedupes by id
  // would otherwise silently drop every manual redelivery. A retry of one row keeps a stable id on purpose;
  // a redelivery is a new delivery and its body should say so. Both writes commit together, or a crash
  // between them leaves a pending row carrying the original's id.
  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.webhookDelivery.create({
      data: {
        organizationId,
        endpointId: original.endpointId,
        eventType: original.eventType,
        payload: original.payload as Prisma.InputJsonValue,
      },
      select: { id: true },
    })
    const payload = { ...(original.payload as Record<string, unknown>), id: row.id }
    await tx.webhookDelivery.update({ where: { id: row.id }, data: { payload: payload as Prisma.InputJsonValue } })
    return row
  })
  await deps.queue.enqueue('webhook.deliver', { deliveryId: created.id }, { retryLimit: DELIVERY_RETRY_LIMIT, retryDelaySeconds: 60, singletonKey: created.id })
  await prisma.webhookDelivery.update({ where: { id: created.id }, data: { enqueuedAt: new Date() } })
  return created.id
}

// A delivery row can exist with no queued job if the process dies between writing it and enqueueing it;
// enqueuedAt is written straight after a successful enqueue, so a null there is the one reliable sign that
// no job lineage was ever created. It has to be that rather than attempts === 0, because a row can also sit
// pending at zero attempts simply because the queue is backed up, and singletonKey would not dedupe the
// second job: it is inert under this queue's `standard` policy (no partial index backs it — see
// createPgBoss/boss.createQueue with no options), so a redundant enqueue means a second live POST.
// A row that was enqueued and whose lineage died anyway is terminalised by expireAbandonedDeliveries.
export async function resumeStuckDeliveries(organizationId: string, queue: Queue): Promise<number> {
  const stuck = await prisma.webhookDelivery.findMany({
    where: {
      organizationId,
      state: 'pending',
      enqueuedAt: null,
      createdAt: { lt: new Date(Date.now() - STUCK_DELIVERY_MS) },
      endpoint: { state: 'active' },
    },
    select: { id: true },
    // Oldest first: those are the rows closest to the abandonment cutoff, and the cap below means a large
    // backlog would otherwise let them expire while newer rows were resumed ahead of them.
    orderBy: { createdAt: 'asc' },
    take: 500,
  })
  for (const delivery of stuck) {
    await queue.enqueue('webhook.deliver', { deliveryId: delivery.id }, { retryLimit: DELIVERY_RETRY_LIMIT, retryDelaySeconds: 60, singletonKey: delivery.id })
    await prisma.webhookDelivery.update({ where: { id: delivery.id }, data: { enqueuedAt: new Date() } })
  }
  return stuck.length
}

// The queue counts a retry when it hands a job out, so a worker killed before recording its attempt burns a
// retry the row never sees. Enough of those exhaust the lineage while attempts stays below the limit, leaving a
// pending row resumeStuckDeliveries will not touch either, since that one only takes rows never enqueued at all.
// Keyed on the enqueue rather than on attempts so both shapes are caught: a lineage that died after several
// attempts, and one that died before recording its first. Past the whole retry envelope such a row is abandoned:
// mark it failed rather than deliver it, because at that age a resend is more likely to surprise the receiver
// than to help it. A row re-enqueued by the sweep carries a fresh enqueuedAt and so survives this pass.
export async function expireAbandonedDeliveries(organizationId: string): Promise<number> {
  const cutoff = new Date(Date.now() - ABANDONED_DELIVERY_MS)
  const result = await prisma.webhookDelivery.updateMany({
    where: {
      organizationId,
      state: 'pending',
      createdAt: { lt: cutoff },
      OR: [{ enqueuedAt: null }, { enqueuedAt: { lt: cutoff } }],
    },
    data: { state: 'failed', error: 'abandoned: the delivery outlived its retry budget' },
  })
  return result.count
}
