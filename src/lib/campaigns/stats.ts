import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'

export type CampaignStats = { sent: number; delivered: number; opened: number; clicked: number; bounced: number; complained: number; failed: number; queued: number; unsubscribed: number }

export const EMPTY_STATS: CampaignStats = { sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, failed: 0, queued: 0, unsubscribed: 0 }

export async function getCampaignStats(organizationId: string, campaignIds: string[]): Promise<Map<string, CampaignStats>> {
  const map = new Map(campaignIds.map((id) => [id, { ...EMPTY_STATS }]))
  if (campaignIds.length === 0) return map
  const rows = await prisma.$queryRaw<Array<CampaignStats & { campaignId: string }>>`
    SELECT m."campaignId" AS "campaignId",
           COUNT(*) FILTER (WHERE m.state IN ('sent', 'delivered', 'bounced', 'complained'))::int AS sent,
           COUNT(*) FILTER (WHERE m.state = 'delivered')::int AS delivered,
           COUNT(*) FILTER (WHERE m.state = 'bounced')::int AS bounced,
           COUNT(*) FILTER (WHERE m.state = 'complained')::int AS complained,
           COUNT(*) FILTER (WHERE m.state = 'failed')::int AS failed,
           COUNT(*) FILTER (WHERE m.state IN ('queued', 'sending'))::int AS queued,
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "MessageEvent" e WHERE e."messageId" = m.id AND e.type = 'open' AND NOT e.automated))::int AS opened,
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "MessageEvent" e WHERE e."messageId" = m.id AND e.type = 'click' AND NOT e.automated))::int AS clicked,
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "MessageEvent" e WHERE e."messageId" = m.id AND e.type = 'unsubscribe'))::int AS unsubscribed
    FROM "Message" m
    WHERE m."organizationId" = ${organizationId}
      AND m."campaignId" IN (${Prisma.join(campaignIds)})
    GROUP BY m."campaignId"`
  for (const { campaignId, ...stats } of rows) map.set(campaignId, stats)
  return map
}

export function rateOf(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 10_000) / 10_000
}

export function percent(part: number, whole: number): string {
  return `${(rateOf(part, whole) * 100).toFixed(1)}%`
}
