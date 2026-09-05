import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { getQueue, type Queue } from '@/lib/queue/queue'
import { DELIVERY_RETRY_LIMIT } from './delivery'
import type { WebhookEventType } from './schemas'

// Optional so an emit site can leave the queue unresolved: awaiting getQueue() in the argument list would
// boot the pg-boss singleton on every event, including the overwhelming majority nothing subscribes to.
export type WebhookDeps = { queue?: Queue }

export function deliveryPayload(deliveryId: string, type: WebhookEventType, data: unknown, createdAt: Date): Record<string, unknown> {
  return { id: deliveryId, type, createdAt: createdAt.toISOString(), data }
}

// A caller may pass the event data directly, or a zero-argument function (sync or async) that
// produces it lazily, so its cost is only paid once at least one endpoint actually subscribes.
export type WebhookEventDataSource = unknown | (() => unknown) | (() => Promise<unknown>)

async function resolveData(data: WebhookEventDataSource): Promise<unknown> {
  return typeof data === 'function' ? await (data as () => unknown | Promise<unknown>)() : data
}

export async function recordWebhookEvent(organizationId: string, type: WebhookEventType, data: WebhookEventDataSource, deps: WebhookDeps): Promise<string[]> {
  const endpoints = await prisma.webhookEndpoint.findMany({
    where: { organizationId, state: 'active', events: { has: type } },
    select: { id: true },
  })
  if (endpoints.length === 0) return []

  const queue = deps.queue ?? (await getQueue())
  const resolved = await resolveData(data)
  const createdAt = new Date()
  const ids: string[] = []
  for (const endpoint of endpoints) {
    // The delivery id is part of the signed body, so the row is created first and its payload written back.
    // Both writes commit together, or a crash between them leaves a pending row the sweep would send empty.
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.webhookDelivery.create({
        data: { organizationId, endpointId: endpoint.id, eventType: type, payload: {}, createdAt },
        select: { id: true },
      })
      const payload = deliveryPayload(created.id, type, resolved, createdAt)
      await tx.webhookDelivery.update({ where: { id: created.id }, data: { payload: payload as Prisma.InputJsonValue } })
      return created
    })
    // Enqueued before the next endpoint so a crash strands one row rather than the whole fan-out, matching startRuns.
    await queue.enqueue('webhook.deliver', { deliveryId: row.id }, { retryLimit: DELIVERY_RETRY_LIMIT, retryDelaySeconds: 60, singletonKey: row.id })
    // Stamped after the enqueue, not before: a crash in between leaves the row sweepable, so it is re-sent
    // rather than silently dropped. At-least-once is the contract the receiver is told to expect.
    await prisma.webhookDelivery.update({ where: { id: row.id }, data: { enqueuedAt: new Date() } })
    ids.push(row.id)
  }

  return ids
}
