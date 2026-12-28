import { isDeepStrictEqual } from 'node:util'
import { Prisma, type ContactStatus, type Segment } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { cursorPage } from '@/lib/api/pagination'
import { slugify } from '@/lib/contacts/lists'
import { SLUG_PATTERN } from '@/lib/email/templates'
import { compileFilter } from './compile'
import { MAX_TRACKED_SEGMENTS } from './membership'
import { parseFilter, type Filter, type SegmentInput } from './schemas'

export const PREVIEW_LIMIT = 25
export const MAX_PREVIEW_LIMIT = 100
export const MAX_SEGMENT_PAGE = 100
// One past the largest page a caller may ask for, so a caller that over-fetches by one to detect a
// next page is not silently cut back to its own page size and told there is nothing more.
const PREVIEW_CEILING = MAX_PREVIEW_LIMIT + 1
const UNFINISHED: Array<'draft' | 'scheduled' | 'sending' | 'paused'> = ['draft', 'scheduled', 'sending', 'paused']

export class SegmentError extends Error {
  constructor(public code: 'slug_taken' | 'invalid_slug' | 'not_found' | 'segment_in_use' | 'segment_is_trigger' | 'too_many_tracked') {
    super(code)
  }
}

export type SegmentContact = { id: string; email: string; firstName: string | null; lastName: string | null; status: ContactStatus }

function base(organizationId: string, filter: Filter): Prisma.Sql {
  return Prisma.sql`FROM "Contact" c WHERE c."organizationId" = ${organizationId} AND ${compileFilter(filter)}`
}

export async function createSegment(organizationId: string, createdById: string | null, input: SegmentInput): Promise<Segment> {
  const slug = input.slug ?? slugify(input.name)
  if (!SLUG_PATTERN.test(slug)) throw new SegmentError('invalid_slug')
  try {
    return await prisma.segment.create({ data: { organizationId, createdById, name: input.name, slug, filter: input.filter as Prisma.InputJsonValue } })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new SegmentError('slug_taken')
    throw err
  }
}

// Parsed rather than compared as stored JSON, so reordered keys and defaults that zod fills in are not
// mistaken for a new definition.
function sameFilter(stored: Prisma.JsonValue, incoming: Filter): boolean {
  try {
    return isDeepStrictEqual(parseFilter(stored), parseFilter(incoming))
  } catch {
    return false
  }
}

export async function updateSegment(organizationId: string, id: string, input: SegmentInput): Promise<Segment> {
  const slug = input.slug ?? slugify(input.name)
  if (!SLUG_PATTERN.test(slug)) throw new SegmentError('invalid_slug')
  const existing = await prisma.segment.findFirst({ where: { id, organizationId }, select: { filter: true } })
  if (!existing) throw new SegmentError('not_found')
  // A rewritten filter moves contacts because the definition changed, not because they did, so the next
  // sweep re-seeds and fires nothing.
  const reseed = !sameFilter(existing.filter, input.filter)
  try {
    const result = await prisma.segment.updateMany({
      where: { id, organizationId },
      data: { name: input.name, slug, filter: input.filter as Prisma.InputJsonValue, ...(reseed ? { seededAt: null } : {}) },
    })
    if (result.count === 0) throw new SegmentError('not_found')
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new SegmentError('slug_taken')
    throw err
  }
  return prisma.segment.findFirstOrThrow({ where: { id, organizationId } })
}

export async function getSegment(organizationId: string, id: string): Promise<Segment | null> {
  return prisma.segment.findFirst({ where: { id, organizationId } })
}

export async function getSegmentBySlug(organizationId: string, slug: string): Promise<Segment | null> {
  return prisma.segment.findUnique({ where: { organizationId_slug: { organizationId, slug } } })
}

export async function listSegments(organizationId: string, opts: { cursor?: string; limit?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), MAX_SEGMENT_PAGE)
  if (opts.cursor) {
    const owned = await prisma.segment.findFirst({ where: { id: opts.cursor, organizationId }, select: { id: true } })
    if (!owned) return { items: [] as Segment[], nextCursor: null }
  }
  const rows = await prisma.segment.findMany({
    where: { organizationId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}

// Untracking drops the set rather than freezing it: a stale membership would be read as current, and the
// next sweep after re-tracking seeds from scratch anyway.
export async function trackSegment(organizationId: string, id: string, tracked: boolean): Promise<Segment> {
  const segment = await getSegment(organizationId, id)
  if (!segment) throw new SegmentError('not_found')
  if (tracked && !segment.tracked) {
    const already = await prisma.segment.count({ where: { organizationId, tracked: true } })
    if (already >= MAX_TRACKED_SEGMENTS) throw new SegmentError('too_many_tracked')
  }
  if (!tracked) await prisma.segmentMembership.deleteMany({ where: { organizationId, segmentId: id } })
  await prisma.segment.update({ where: { id }, data: { tracked, ...(tracked ? {} : { seededAt: null, lastSweptAt: null }) } })
  return prisma.segment.findFirstOrThrow({ where: { id, organizationId } })
}

export async function deleteSegment(organizationId: string, id: string): Promise<void> {
  const segment = await getSegment(organizationId, id)
  if (!segment) throw new SegmentError('not_found')
  // Checked before the campaign case because the database will veto this one whatever the automation's
  // state, so reporting the campaign first would send the caller to fix the wrong thing.
  const isTrigger = await prisma.automation.count({ where: { organizationId, triggerSegmentId: id } })
  if (isTrigger > 0) throw new SegmentError('segment_is_trigger')
  const inUse = await prisma.campaign.count({ where: { organizationId, segmentId: id, state: { in: UNFINISHED } } })
  if (inUse > 0) throw new SegmentError('segment_in_use')
  await prisma.segment.deleteMany({ where: { id, organizationId } })
}

export async function countSegment(organizationId: string, filter: Filter): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ count: number }>>(Prisma.sql`SELECT COUNT(*)::int AS count ${base(organizationId, filter)}`)
  return rows[0]?.count ?? 0
}

export async function previewSegment(organizationId: string, filter: Filter, opts: { after?: string | null; limit?: number } = {}): Promise<SegmentContact[]> {
  const limit = Math.min(Math.max(opts.limit ?? PREVIEW_LIMIT, 1), PREVIEW_CEILING)
  const after = opts.after ?? null
  return prisma.$queryRaw<SegmentContact[]>(Prisma.sql`
    SELECT c.id, c.email, c."firstName", c."lastName", c.status
    ${base(organizationId, filter)}
      AND (${after}::text IS NULL OR c.id > ${after})
    ORDER BY c.id
    LIMIT ${limit}`)
}

// The single-contact question is the set question with one more clause, so a branch and a preview can never
// disagree about what a filter means.
export async function matchesFilter(organizationId: string, contactId: string, filter: Filter): Promise<boolean> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT c.id ${base(organizationId, filter)} AND c.id = ${contactId} LIMIT 1`)
  return rows.length > 0
}
