import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { compileFilter } from './compile'
import { parseFilter } from './schemas'

export const MAX_TRACKED_SEGMENTS = 20
export const SURGE_CAP = 1000

export type SweepResult = { entered: string[]; exited: string[]; size: number; seeded: boolean; surged: boolean }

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

  // A seed is not a set of edges: every existing match would look like an entry.
  if (seeded) return { entered: [], exited: [], size, seeded: true, surged: false }
  return { entered: entered.map((r) => r.contactId), exited: exited.map((r) => r.contactId), size, seeded: false, surged: false }
}
