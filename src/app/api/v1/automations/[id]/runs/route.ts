import type { RunState } from '@prisma/client'
import { withApiKey } from '@/lib/api/auth'
import { apiError, json } from '@/lib/api/respond'
import { parseLimit } from '@/lib/api/pagination'
import { runView } from '@/lib/api/views'
import { getAutomation } from '@/lib/automations/automations'
import { listRuns } from '@/lib/automations/runs'

const STATES: RunState[] = ['running', 'completed', 'stopped', 'failed']

export const GET = withApiKey('read', async (req, ctx, params) => {
  const automation = await getAutomation(ctx.organizationId, params.id)
  if (!automation) return apiError(404, 'not_found', 'Automation not found.')
  const search = new URL(req.url).searchParams
  const state = search.get('state')
  const page = await listRuns(ctx.organizationId, {
    automationId: automation.id,
    state: state && STATES.includes(state as RunState) ? (state as RunState) : undefined,
    limit: parseLimit(search),
    cursor: search.get('cursor') ?? undefined,
  })
  return json({ data: page.items.map(runView), nextCursor: page.nextCursor })
})
