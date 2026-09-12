import { Prisma, type ContactStatus } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { startRuns } from '@/lib/automations/triggers'
import type { Queue } from '@/lib/queue/queue'
import { compileFilter } from './compile'
import { parseFilter } from './schemas'
import { recordSnapshot } from './snapshots'

export const MAX_TRACKED_SEGMENTS = 20
export const SURGE_CAP = 1000
export const MAX_MEMBER_PAGE = 100
// One past the largest page a caller may ask for, so a route that over-fetches by one to detect a next
// page is not clamped back to its own page size and told there is nothing more.
const MEMBER_CEILING = MAX_MEMBER_PAGE + 1

export type SweepResult = { entered: string[]; exited: string[]; size: number; seeded: boolean; surged: boolean }
export type SegmentMember = { id: string; email: string; firstName: string | null; lastName: string | null; status: ContactStatus; enteredAt: Date }

export async function listSegmentMembers(
  organizationId: string,
  segmentId: string,
  opts: { after?: string | null; limit?: number } = {},
): Promise<SegmentMember[]> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), MEMBER_CEILING)
  const after = opts.after ?? null
  const rows = await prisma.segmentMembership.findMany({
    where: { organizationId, segmentId, ...(after ? { contactId: { gt: after } } : {}) },
    orderBy: { contactId: 'asc' },
    take: limit,
    select: { enteredAt: true, contact: { select: { id: true, email: true, firstName: true, lastName: true, status: true } } },
  })
  return rows.map((r) => ({ ...r.contact, enteredAt: r.enteredAt }))
}

export async function memberCounts(organizationId: string, segmentIds: string[]): Promise<Map<string, number>> {
  if (segmentIds.length === 0) return new Map()
  const rows = await prisma.segmentMembership.groupBy({
    by: ['segmentId'],
    where: { organizationId, segmentId: { in: segmentIds } },
    _count: { contactId: true },
  })
  return new Map(rows.map((r) => [r.segmentId, r._count.contactId]))
}

// Both statements return the rows they moved, so the deltas come from the statements that apply them:
// no read-then-diff, and no window in which a second sweep sees a half-applied state.
export async function sweepSegment(organizationId: string, segmentId: string): Promise<SweepResult> {
  const segment = await prisma.segment.findFirstOrThrow({ where: { id: segmentId, organizationId }, select: { filter: true, seededAt: true } })
  const filterSql = compileFilter(parseFilter(segment.filter))
  const seeded = segment.seededAt === null

  const entered = await prisma.$queryRaw<Array<{ contactId: string }>>(Prisma.sql`
    INSERT INTO "SegmentMembership" ("organizationId", "segmentId", "contactId", "enteredAt")
    SELECT ${organizationId}, ${segmentId}, c.id, now()
    FROM "Contact" c
    WHERE c."organizationId" = ${organizationId} AND ${filterSql}
    ON CONFLICT ("segmentId", "contactId") DO NOTHING
    RETURNING "contactId"`)

  const exited = await prisma.$queryRaw<Array<{ contactId: string }>>(Prisma.sql`
    DELETE FROM "SegmentMembership" m
    WHERE m."segmentId" = ${segmentId}
      AND NOT EXISTS (
        SELECT 1 FROM "Contact" c
        WHERE c.id = m."contactId" AND c."organizationId" = ${organizationId} AND ${filterSql}
      )
    RETURNING m."contactId"`)

  const size = await prisma.segmentMembership.count({ where: { segmentId } })
  await prisma.segment.update({ where: { id: segmentId }, data: { lastSweptAt: new Date(), ...(seeded ? { seededAt: new Date() } : {}) } })

  // A seed is not a set of edges: every existing match would look like an entry. Its snapshot still
  // records the size, so the chart starts where tracking started rather than at zero.
  if (seeded) {
    await recordSnapshot(organizationId, segmentId, { size, entered: 0, exited: 0 })
    return { entered: [], exited: [], size, seeded: true, surged: false }
  }
  await recordSnapshot(organizationId, segmentId, { size, entered: entered.length, exited: exited.length })
  return {
    entered: entered.map((r) => r.contactId),
    exited: exited.map((r) => r.contactId),
    size,
    seeded: false,
    // A thousand entries in one sweep is a data event, not a customer-behaviour event: almost always an
    // import or a filter edit that escaped the re-seed rule, and a thousand runs is the wrong answer to it.
    surged: entered.length > SURGE_CAP,
  }
}

async function fire(organizationId: string, segmentId: string, result: SweepResult, queue: Queue) {
  if (result.seeded || result.surged) return
  for (const [type, contactIds] of [
    ['segment_entered', result.entered],
    ['segment_exited', result.exited],
  ] as const) {
    if (contactIds.length === 0) continue
    // Counted once per direction so a segment nothing listens to never reaches the per-contact loop.
    const listening = await prisma.automation.count({ where: { organizationId, state: 'active', triggerType: type, triggerSegmentId: segmentId } })
    if (listening === 0) continue
    for (const contactId of contactIds) await startRuns(organizationId, contactId, { type, segmentId }, queue)
  }
}

export async function sweepOrganizationSegments(organizationId: string, deps: { queue: Queue }): Promise<void> {
  // Nulls first so a segment that has never been swept is seeded on this pass rather than queueing
  // behind every segment that already carries a timestamp.
  const segments = await prisma.segment.findMany({
    where: { organizationId, tracked: true },
    orderBy: { lastSweptAt: { sort: 'asc', nulls: 'first' } },
    select: { id: true },
  })
  for (const segment of segments) {
    try {
      const result = await sweepSegment(organizationId, segment.id)
      if (result.surged) console.warn(`Segment ${segment.id} entered ${result.entered.length} contacts in one sweep; fired none of them`)
      await fire(organizationId, segment.id, result, deps.queue)
    } catch (err) {
      console.error(`Segment sweep failed for ${segment.id}`, err)
    }
  }
}
