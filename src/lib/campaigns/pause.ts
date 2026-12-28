import type { Campaign } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { campaignView } from '@/lib/api/views'
import { recordWebhookEvent } from '@/lib/webhooks/events'
import { CampaignError } from './campaigns'
import { CAMPAIGN_SEND_EXPIRY_SECONDS } from './expand'
import { effectiveRate, reserveSendSlots, slotTimes } from './pacing'
import { EMPTY_STATS, getCampaignStats, percent } from './stats'

// The limits at which Amazon SES and the big inbox providers start treating a sender as a spammer
// are 5% bounces and 0.1% complaints. Pausing below them leaves room to fix the list first. The
// minimums keep one early bounce from stopping a large send: a complaint rate means nothing
// until enough mail has been sent for 0.08% to be at least one person.
export const HEALTH_LIMITS = {
  bounceRate: 0.025,
  bounceMinSent: 100,
  complaintRate: 0.0008,
  complaintMinSent: 1250,
}

const RESUME_PAGE = 500

export async function pauseCampaign(organizationId: string, id: string, reason: string): Promise<Campaign> {
  const claimed = await prisma.campaign.updateMany({ where: { id, organizationId, state: 'sending' }, data: { state: 'paused', pausedReason: reason } })
  if (claimed.count === 0) {
    const existing = await prisma.campaign.findFirst({ where: { id, organizationId }, select: { id: true } })
    if (!existing) throw new CampaignError('not_found', 'Campaign not found.')
    throw new CampaignError('invalid_state', 'Only a campaign that is sending can be paused.')
  }
  const paused = await prisma.campaign.findFirstOrThrow({ where: { id, organizationId } })
  try {
    const stats = await getCampaignStats(organizationId, [id])
    await recordWebhookEvent(organizationId, 'campaign.paused', campaignView(paused, stats.get(id) ?? EMPTY_STATS), {})
  } catch (err) {
    console.error('Webhook emit failed', err)
  }
  return paused
}

/**
 * Messages that were queued when the campaign paused are still `queued`; their jobs either ran and
 * stepped aside (see the email.send handler) or have not reached their start time yet. Enqueueing
 * again under the message id as singleton key covers both: a waiting job absorbs the duplicate,
 * a finished one does not block it.
 */
export async function resumeCampaign(organizationId: string, id: string, deps: { queue: Queue }): Promise<Campaign> {
  const claimed = await prisma.campaign.updateMany({ where: { id, organizationId, state: 'paused' }, data: { state: 'sending', pausedReason: null } })
  if (claimed.count === 0) {
    const existing = await prisma.campaign.findFirst({ where: { id, organizationId }, select: { id: true } })
    if (!existing) throw new CampaignError('not_found', 'Campaign not found.')
    throw new CampaignError('invalid_state', 'Only a paused campaign can be resumed.')
  }
  const config = await prisma.sesConfiguration.findUnique({ where: { organizationId }, select: { sandbox: true, maxSendRate: true } })
  const rate = effectiveRate(config)
  let after: string | undefined
  for (;;) {
    const page = await prisma.message.findMany({
      where: { organizationId, campaignId: id, state: 'queued', ...(after ? { id: { gt: after } } : {}) },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: RESUME_PAGE,
    })
    if (page.length === 0) break
    const slots = slotTimes(await reserveSendSlots(organizationId, page.length, rate), page.length, rate)
    for (const [i, m] of page.entries()) {
      await prisma.message.update({ where: { id: m.id }, data: { scheduledFor: slots[i] } })
      await deps.queue.enqueue('email.send', { messageId: m.id }, { startAfter: slots[i], singletonKey: m.id })
    }
    after = page[page.length - 1].id
  }
  const campaign = await prisma.campaign.findFirstOrThrow({ where: { id, organizationId } })
  // Expansion stops at the page boundary when a campaign pauses, so the rest of the audience is picked up here.
  await deps.queue.enqueue('campaign.send', { campaignId: id }, { singletonKey: `${id}:resume:${campaign.updatedAt.toISOString()}`, expireInSeconds: CAMPAIGN_SEND_EXPIRY_SECONDS })
  return campaign
}

export function healthBreach(counts: { sent: number; bounced: number; complained: number }): string | null {
  const { sent, bounced, complained } = counts
  if (sent >= HEALTH_LIMITS.bounceMinSent && bounced / sent > HEALTH_LIMITS.bounceRate) {
    return `Hard bounces reached ${percent(bounced, sent)} of ${sent} sent, above the ${percent(HEALTH_LIMITS.bounceRate, 1)} limit. Clean the list before resuming.`
  }
  if (sent >= HEALTH_LIMITS.complaintMinSent && complained / sent > HEALTH_LIMITS.complaintRate) {
    return `Spam complaints reached ${percent(complained, sent)} of ${sent} sent, above the ${(HEALTH_LIMITS.complaintRate * 100).toFixed(2)}% limit. Check who is on the list and whether they asked for this email before resuming.`
  }
  return null
}

export async function checkCampaignHealth(organizationId: string, campaignId: string): Promise<boolean> {
  const campaign = await prisma.campaign.findFirst({ where: { id: campaignId, organizationId, state: 'sending' }, select: { id: true } })
  if (!campaign) return false
  // Runs on every bounce and complaint, so it counts message states only, not the event joins of getCampaignStats.
  const [counts] = await prisma.$queryRaw<Array<{ sent: number; bounced: number; complained: number }>>`
    SELECT COUNT(*) FILTER (WHERE state IN ('sent', 'delivered', 'bounced', 'complained'))::int AS sent,
           COUNT(*) FILTER (WHERE state = 'bounced')::int AS bounced,
           COUNT(*) FILTER (WHERE state = 'complained')::int AS complained
    FROM "Message" WHERE "organizationId" = ${organizationId} AND "campaignId" = ${campaignId}`
  const reason = healthBreach(counts)
  if (!reason) return false
  try {
    await pauseCampaign(organizationId, campaignId, reason)
  } catch (err) {
    if (err instanceof CampaignError) return false
    throw err
  }
  return true
}
