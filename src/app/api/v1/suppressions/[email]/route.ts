import { withApiKey } from '@/lib/api/auth'
import { apiError } from '@/lib/api/respond'
import { removeSuppression } from '@/lib/email/suppression'

export const DELETE = withApiKey(async (_req, ctx, params) => {
  const removed = await removeSuppression(ctx.organizationId, decodeURIComponent(params.email))
  return removed ? new Response(null, { status: 204 }) : apiError(404, 'not_found', 'Suppression not found.')
})
