import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { claimCampaign, completeCampaignIfDone, expandCampaign } from '@/lib/campaigns/expand'

export async function handleCampaignSend({ campaignId }: { campaignId: string }, deps: { queue: Queue }): Promise<void> {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { state: true, scheduledAt: true } })
  if (!campaign) return
  if (campaign.state === 'scheduled') {
    // A stale job for a campaign rescheduled to a later time: refuse to claim early.
    if (campaign.scheduledAt && campaign.scheduledAt.getTime() - Date.now() > 1000) return
    await claimCampaign(campaignId)
  }
  const current = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { state: true, expansionDone: true } })
  if (current.state !== 'sending') return
  if (!current.expansionDone) await expandCampaign(campaignId, deps)
  await completeCampaignIfDone(campaignId)
}
