import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { pickWinner } from '@/lib/campaigns/ab-test'
import { claimCampaign, completeCampaignIfDone, expandCampaign } from '@/lib/campaigns/expand'

export async function handleCampaignSend({ campaignId }: { campaignId: string }, deps: { queue: Queue }): Promise<void> {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { state: true, scheduledAt: true } })
  if (!campaign) return
  if (campaign.state === 'scheduled') {
    // A stale job for a campaign rescheduled to a later time: refuse to claim early.
    if (campaign.scheduledAt && campaign.scheduledAt.getTime() - Date.now() > 1000) return
    await claimCampaign(campaignId, deps)
  }
  const current = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { state: true, organizationId: true, testPercent: true, testWinner: true, testEndsAt: true } })
  if (current.state !== 'sending') return
  if (current.testPercent !== null && current.testWinner === null && current.testEndsAt && current.testEndsAt.getTime() - Date.now() <= 1000) {
    await pickWinner(current.organizationId, campaignId)
  }
  const after = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId }, select: { expansionDone: true } })
  if (!after.expansionDone) await expandCampaign(campaignId, deps)
  await completeCampaignIfDone(campaignId)
}
