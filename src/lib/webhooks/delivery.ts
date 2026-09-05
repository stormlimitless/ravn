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

export type DeliveryDeps = { fetch?: typeof globalThis.fetch }

export async function deliverWebhook(deliveryId: string, deps: DeliveryDeps = {}): Promise<'delivered' | 'skipped'> {
  const delivery = await prisma.webhookDelivery.findUnique({ where: { id: deliveryId }, include: { endpoint: true } })
  if (!delivery || delivery.state !== 'pending') return 'skipped'
  if (delivery.endpoint.state !== 'active') return 'skipped'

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
  await prisma.webhookDelivery.update({
    where: { id: delivery.id },
    data: {
      attempts: { increment: 1 },
      responseStatus: status,
      responseBody: status === null ? null : text,
      error: transportError,
      ...(ok ? { state: 'delivered' as const, deliveredAt: new Date() } : {}),
    },
  })

  if (!ok) throw new Error(`Webhook delivery failed: ${transportError ?? `status ${status}`}`)

  await prisma.webhookEndpoint.update({ where: { id: delivery.endpointId }, data: { failureCount: 0, lastError: null } })
  return 'delivered'
}

export async function failDelivery(deliveryId: string, error: string): Promise<void> {
  const delivery = await prisma.webhookDelivery.findUnique({ where: { id: deliveryId }, select: { id: true, state: true, endpointId: true } })
  if (!delivery || delivery.state !== 'pending') return
  await prisma.webhookDelivery.updateMany({ where: { id: delivery.id, state: 'pending' }, data: { state: 'failed', error: error.slice(0, 500) } })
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
  const original = await prisma.webhookDelivery.findFirst({ where: { id: deliveryId, organizationId } })
  if (!original) throw new WebhookError('not_found', 'Webhook delivery not found.')
  const created = await prisma.webhookDelivery.create({
    data: {
      organizationId,
      endpointId: original.endpointId,
      eventType: original.eventType,
      payload: original.payload as Prisma.InputJsonValue,
    },
    select: { id: true },
  })
  // The redelivered body keeps the original delivery id so a receiver that deduplicates still recognises it.
  await deps.queue.enqueue('webhook.deliver', { deliveryId: created.id }, { retryLimit: DELIVERY_RETRY_LIMIT, retryDelaySeconds: 60, singletonKey: created.id })
  return created.id
}

// A delivery row can exist with no queued job if the process dies between writing it and enqueueing it;
// this re-enqueues those that are still pending, past the threshold, and whose endpoint is still active.
export async function resumeStuckDeliveries(organizationId: string, queue: Queue): Promise<number> {
  const stuck = await prisma.webhookDelivery.findMany({
    where: {
      organizationId,
      state: 'pending',
      createdAt: { lt: new Date(Date.now() - STUCK_DELIVERY_MS) },
      endpoint: { state: 'active' },
    },
    select: { id: true },
    take: 500,
  })
  for (const delivery of stuck) {
    await queue.enqueue('webhook.deliver', { deliveryId: delivery.id }, { retryLimit: DELIVERY_RETRY_LIMIT, retryDelaySeconds: 60, singletonKey: delivery.id })
  }
  return stuck.length
}
