import { withApiKey } from '@/lib/api/auth'
import { apiError, json } from '@/lib/api/respond'
import { automationView } from '@/lib/api/views'
import { EMPTY_RUN_COUNTS, getAutomation, getRunCounts } from '@/lib/automations/automations'

export const GET = withApiKey('read', async (_req, ctx, params) => {
  const automation = await getAutomation(ctx.organizationId, params.id)
  if (!automation) return apiError(404, 'not_found', 'Automation not found.')
  const counts = await getRunCounts(ctx.organizationId, [automation.id])
  return json(automationView(automation, counts.get(automation.id) ?? EMPTY_RUN_COUNTS, { steps: true }))
})
