import { withApiKey } from '@/lib/api/auth'
import { apiError, json } from '@/lib/api/respond'
import { webhookEndpointView } from '@/lib/api/views'
import { getEndpoint } from '@/lib/webhooks/endpoints'

export const GET = withApiKey('read', async (_req, ctx, params) => {
  const endpoint = await getEndpoint(ctx.organizationId, params.id)
  if (!endpoint) return apiError(404, 'not_found', 'Webhook endpoint not found.')
  return json(webhookEndpointView(endpoint))
})
