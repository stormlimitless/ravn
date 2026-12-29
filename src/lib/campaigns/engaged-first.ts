import { Prisma, type Campaign } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { CampaignError } from './campaigns'
import { CAMPAIGN_SEND_EXPIRY_SECONDS } from './expand'

export const ENGAGED_WINDOW_DAYS = 90

export function holdsBackUnengaged(c: Pick<Campaign, 'engagedFirst' | 'restReleasedAt'>): boolean {
  return c.engagedFirst && c.restReleasedAt === null
}

/** The ids among `contactIds` that a person opened or clicked something for within the window. */
export async function engagedContactIds(organizationId: string, contactIds: string[]): Promise<Set<string>> {
  if (contactIds.length === 0) return new Set()
  const since = new Date(Date.now() - ENGAGED_WINDOW_DAYS * 86_400_000)
  const rows = await prisma.$queryRaw<Array<{ contactId: string }>>`
    SELECT DISTINCT m."contactId" AS "contactId"
    FROM "Message" m
    JOIN "MessageEvent" e ON e."messageId" = m.id
    WHERE m."organizationId" = ${organizationId} AND m."contactId" IN (${Prisma.join(contactIds)})
      AND e.type IN ('open', 'click') AND NOT e.automated AND e."occurredAt" > ${since}`
  return new Set(rows.map((r) => r.contactId))
}

/**
 * Reopens a finished engaged-first campaign for everyone it held back. Contacts it already reached
 * keep their recipient rows, so the new pass skips them.
 */
export async function sendToRest(organizationId: string, id: string, deps: { queue: Queue }): Promise<Campaign> {
  const claimed = await prisma.campaign.updateMany({
    where: { id, organizationId, state: 'sent', engagedFirst: true, restReleasedAt: null },
    data: { state: 'sending', restReleasedAt: new Date(), completedAt: null, expansionCursor: null, expansionDone: false },
  })
  if (claimed.count === 0) {
    const existing = await prisma.campaign.findFirst({ where: { id, organizationId }, select: { id: true } })
    if (!existing) throw new CampaignError('not_found', 'Campaign not found.')
    throw new CampaignError('invalid_state', 'Only a sent engaged-first campaign can go to the rest of its audience.')
  }
  await deps.queue.enqueue('campaign.send', { campaignId: id }, { expireInSeconds: CAMPAIGN_SEND_EXPIRY_SECONDS })
  return prisma.campaign.findFirstOrThrow({ where: { id, organizationId } })
}
