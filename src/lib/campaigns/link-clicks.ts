import { prisma } from '@/lib/db/prisma'

export type LinkClicks = { url: string; label: string | null; people: number; clicks: number }

const LIMIT = 50

/**
 * Human clicks per link. Unsubscribe and view-in-browser links are signed per recipient, so they
 * are folded into one row each instead of one row per person.
 */
export async function getLinkClicks(organizationId: string, campaignId: string): Promise<LinkClicks[]> {
  const rows = await prisma.$queryRaw<Array<{ url: string; people: number; clicks: number }>>`
    SELECT regexp_replace(e.payload->'click'->>'link', '/(u|w)/[A-Za-z0-9_-]+$', '/\\1/') AS url,
           COUNT(DISTINCT e."messageId")::int AS people,
           COUNT(*)::int AS clicks
    FROM "MessageEvent" e
    JOIN "Message" m ON m.id = e."messageId"
    WHERE m."organizationId" = ${organizationId} AND m."campaignId" = ${campaignId}
      AND e.type = 'click' AND NOT e.automated AND e.payload->'click'->>'link' IS NOT NULL
    GROUP BY 1
    ORDER BY people DESC, clicks DESC, url
    LIMIT ${LIMIT}`
  return rows.map((r) => ({ ...r, label: r.url.endsWith('/u/') ? 'Unsubscribe link' : r.url.endsWith('/w/') ? 'View in browser' : null }))
}
