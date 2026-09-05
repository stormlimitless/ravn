import { withApiKey } from '@/lib/api/auth'
import { json } from '@/lib/api/respond'
import { parseLimit } from '@/lib/api/pagination'
import { automationView } from '@/lib/api/views'
import { EMPTY_RUN_COUNTS, getRunCounts, listAutomations } from '@/lib/automations/automations'

export const GET = withApiKey('read', async (req, ctx) => {
  const params = new URL(req.url).searchParams
  const page = await listAutomations(ctx.organizationId, { limit: parseLimit(params), cursor: params.get('cursor') ?? undefined })
  const counts = await getRunCounts(ctx.organizationId, page.items.map((a) => a.id))
  return json({ data: page.items.map((a) => automationView(a, counts.get(a.id) ?? EMPTY_RUN_COUNTS)), nextCursor: page.nextCursor })
})
