import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { DELIVERY_RETRY_LIMIT } from './delivery'
import type { WebhookEventType } from './schemas'

export type WebhookDeps = { queue: Queue }

export function deliveryPayload(deliveryId: string, type: WebhookEventType, data: unknown, createdAt: Date): Record<string, unknown> {
  return { id: deliveryId, type, createdAt: createdAt.toISOString(), data }
}

export async function recordWebhookEvent(organizationId: string, type: WebhookEventType, data: unknown, deps: WebhookDeps): Promise<string[]> {
  const endpoints = await prisma.webhookEndpoint.findMany({
    where: { organizationId, state: 'active', events: { has: type } },
    select: { id: true },
  })
  if (endpoints.length === 0) return []

  const createdAt = new Date()
  const ids: string[] = []
  for (const endpoint of endpoints) {
    // The delivery id is part of the signed body, so the row is created first and its payload written back.
    const row = await prisma.webhookDelivery.create({
      data: { organizationId, endpointId: endpoint.id, eventType: type, payload: {}, createdAt },
      select: { id: true },
    })
    const payload = deliveryPayload(row.id, type, data, createdAt)
    await prisma.webhookDelivery.update({ where: { id: row.id }, data: { payload: payload as Prisma.InputJsonValue } })
    // Enqueued before the next endpoint so a crash strands one row rather than the whole fan-out, matching startRuns.
    await deps.queue.enqueue('webhook.deliver', { deliveryId: row.id }, { retryLimit: DELIVERY_RETRY_LIMIT, retryDelaySeconds: 60, singletonKey: row.id })
    ids.push(row.id)
  }

  return ids
}
