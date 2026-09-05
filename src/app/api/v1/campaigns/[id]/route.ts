import { withApiKey } from '@/lib/api/auth'
import { apiError, json } from '@/lib/api/respond'
import { campaignView } from '@/lib/api/views'
import { getCampaign } from '@/lib/campaigns/campaigns'
import { EMPTY_STATS, getCampaignStats } from '@/lib/campaigns/stats'

export const GET = withApiKey('read', async (_req, ctx, params) => {
  const campaign = await getCampaign(ctx.organizationId, params.id)
  if (!campaign) return apiError(404, 'not_found', 'Campaign not found.')
  const stats = await getCampaignStats(ctx.organizationId, [campaign.id])
  return json(campaignView(campaign, stats.get(campaign.id) ?? EMPTY_STATS))
})
