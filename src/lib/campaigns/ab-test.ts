import { createHash } from 'node:crypto'
import type { Campaign, TestMetric } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/db/prisma'

export const TEST_PERCENTS = [10, 20, 30, 40, 50] as const
export const TEST_HOURS = [1, 2, 4, 8, 12, 24] as const
export const MAX_TEST_SUBJECTS = 2

export const AbTestInputSchema = z.object({
  testSubjects: z.array(z.string().trim().min(1).max(998)).max(MAX_TEST_SUBJECTS),
  testPercent: z.union(TEST_PERCENTS.map((n) => z.literal(n))),
  testMetric: z.enum(['opens', 'clicks']),
  testHours: z.union(TEST_HOURS.map((n) => z.literal(n))),
})
export type AbTestInput = z.infer<typeof AbTestInputSchema>

type TestFields = Pick<Campaign, 'id' | 'subject' | 'testSubjects' | 'testPercent' | 'testWinner'>

export function isAbTest(c: Pick<Campaign, 'testSubjects' | 'testPercent'>): boolean {
  return c.testPercent !== null && c.testSubjects.length > 0
}

export function variantSubjects(c: Pick<Campaign, 'subject' | 'testSubjects'>): string[] {
  return [c.subject, ...c.testSubjects]
}

// Hashing instead of random draws keeps a contact in the same group when a page is retried or
// expansion resumes after a crash, without storing the draw anywhere.
export function testBucket(campaignId: string, contactId: string): number {
  return createHash('sha256').update(`${campaignId}:${contactId}`).digest().readUInt32BE(0) % 100
}

/**
 * The variant a contact gets, or null while the test runs and the contact is in the holdout that
 * waits for the winner.
 */
export function variantFor(c: TestFields, contactId: string): number | null {
  if (!isAbTest(c)) return 0
  if (c.testWinner !== null) return c.testWinner
  const bucket = testBucket(c.id, contactId)
  return bucket < c.testPercent! ? bucket % (c.testSubjects.length + 1) : null
}

export type VariantStats = { variant: number; subject: string; sent: number; opened: number; clicked: number }

export async function getVariantStats(organizationId: string, campaign: Pick<Campaign, 'id' | 'subject' | 'testSubjects'>): Promise<VariantStats[]> {
  const rows = await prisma.$queryRaw<Array<{ variant: number; sent: number; opened: number; clicked: number }>>`
    SELECT r.variant AS variant,
           COUNT(*) FILTER (WHERE m.state IN ('sent', 'delivered', 'bounced', 'complained'))::int AS sent,
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "MessageEvent" e WHERE e."messageId" = m.id AND e.type = 'open' AND NOT e.automated))::int AS opened,
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "MessageEvent" e WHERE e."messageId" = m.id AND e.type = 'click' AND NOT e.automated))::int AS clicked
    FROM "CampaignRecipient" r
    JOIN "Message" m ON m.id = r."messageId"
    WHERE r."organizationId" = ${organizationId} AND r."campaignId" = ${campaign.id}
    GROUP BY r.variant`
  const byVariant = new Map(rows.map((r) => [r.variant, r]))
  return variantSubjects(campaign).map((subject, variant) => ({ variant, subject, sent: 0, opened: 0, clicked: 0, ...byVariant.get(variant) }))
}

/** Highest rate wins; a tie, or a test nobody engaged with, goes to the earlier variant. */
export function chooseWinner(stats: VariantStats[], metric: TestMetric): number {
  let best = 0
  let bestRate = -1
  for (const s of stats) {
    const rate = s.sent === 0 ? 0 : (metric === 'opens' ? s.opened : s.clicked) / s.sent
    if (rate > bestRate) {
      best = s.variant
      bestRate = rate
    }
  }
  return best
}

/**
 * Records the winner and reopens expansion so the next pass sends it to the holdout. Contacts in
 * the test already have recipient rows, so that pass skips them.
 */
export async function pickWinner(organizationId: string, campaignId: string): Promise<number | null> {
  const campaign = await prisma.campaign.findFirst({ where: { id: campaignId, organizationId, state: 'sending', testWinner: null, testPercent: { not: null } } })
  if (!campaign) return null
  const winner = chooseWinner(await getVariantStats(organizationId, campaign), campaign.testMetric)
  const claimed = await prisma.campaign.updateMany({
    where: { id: campaignId, state: 'sending', testWinner: null },
    data: { testWinner: winner, expansionCursor: null, expansionDone: false },
  })
  return claimed.count > 0 ? winner : null
}
