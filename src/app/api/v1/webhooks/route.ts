import { withApiKey } from '@/lib/api/auth'
import { json } from '@/lib/api/respond'
import { parseLimit } from '@/lib/api/pagination'
import { webhookEndpointView } from '@/lib/api/views'
import { listEndpoints } from '@/lib/webhooks/endpoints'

export const GET = withApiKey('read', async (req, ctx) => {
  const params = new URL(req.url).searchParams
  const page = await listEndpoints(ctx.organizationId, { limit: parseLimit(params), cursor: params.get('cursor') ?? undefined })
  return json({ data: page.items.map(webhookEndpointView), nextCursor: page.nextCursor })
})
