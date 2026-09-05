import { withApiKey } from '@/lib/api/auth'
import { json } from '@/lib/api/respond'
import { parseLimit } from '@/lib/api/pagination'
import { campaignView } from '@/lib/api/views'
import { listCampaigns } from '@/lib/campaigns/campaigns'
import { EMPTY_STATS, getCampaignStats } from '@/lib/campaigns/stats'

export const GET = withApiKey('read', async (req, ctx) => {
  const params = new URL(req.url).searchParams
  const page = await listCampaigns(ctx.organizationId, { limit: parseLimit(params), cursor: params.get('cursor') ?? undefined })
  const stats = await getCampaignStats(ctx.organizationId, page.items.map((c) => c.id))
  return json({ data: page.items.map((c) => campaignView(c, stats.get(c.id) ?? EMPTY_STATS)), nextCursor: page.nextCursor })
})
