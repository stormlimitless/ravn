import type { WebhookDeliveryState } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { withApiKey } from '@/lib/api/auth'
import { apiError, json } from '@/lib/api/respond'
import { cursorPage, parseLimit } from '@/lib/api/pagination'
import { webhookDeliveryView } from '@/lib/api/views'
import { getEndpoint } from '@/lib/webhooks/endpoints'

const STATES: WebhookDeliveryState[] = ['pending', 'delivered', 'failed']

export const GET = withApiKey('read', async (req, ctx, params) => {
  const endpoint = await getEndpoint(ctx.organizationId, params.id)
  if (!endpoint) return apiError(404, 'not_found', 'Webhook endpoint not found.')
  const search = new URL(req.url).searchParams
  const state = search.get('state')
  const filter = STATES.includes(state as WebhookDeliveryState) ? (state as WebhookDeliveryState) : undefined
  const limit = parseLimit(search)
  const cursor = search.get('cursor') ?? undefined
  if (cursor) {
    // Prisma resolves a cursor by a bare id lookup that ignores the where clause, so a delivery belonging to
    // another endpoint of this organization would silently anchor the page at the wrong offset.
    const owned = await prisma.webhookDelivery.findFirst({ where: { id: cursor, organizationId: ctx.organizationId, endpointId: endpoint.id }, select: { id: true } })
    if (!owned) return json({ data: [], nextCursor: null })
  }
  const rows = await prisma.webhookDelivery.findMany({
    where: { organizationId: ctx.organizationId, endpointId: endpoint.id, ...(filter ? { state: filter } : {}) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  })
  const page = cursorPage(rows, limit)
  return json({ data: page.items.map(webhookDeliveryView), nextCursor: page.nextCursor })
})
