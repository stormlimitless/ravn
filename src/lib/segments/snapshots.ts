import type { SegmentSnapshot } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'

export const MAX_HISTORY = 100
const DAILY_MS = 24 * 60 * 60_000

// A flat week would otherwise chart as a single point, so a sweep that moved nothing still records one
// snapshot a day. Counts come from the sweep rather than from two sizes, which would report nothing for
// a sweep that swapped two contacts for two others.
export async function recordSnapshot(organizationId: string, segmentId: string, moved: { size: number; entered: number; exited: number }): Promise<void> {
  if (moved.entered === 0 && moved.exited === 0) {
    const newest = await prisma.segmentSnapshot.findFirst({ where: { organizationId, segmentId }, orderBy: { at: 'desc' }, select: { at: true } })
    if (newest && newest.at.getTime() > Date.now() - DAILY_MS) return
  }
  await prisma.segmentSnapshot.create({ data: { organizationId, segmentId, size: moved.size, entered: moved.entered, exited: moved.exited } })
}

export async function segmentHistory(organizationId: string, segmentId: string, opts: { limit?: number } = {}): Promise<SegmentSnapshot[]> {
  const limit = Math.min(Math.max(opts.limit ?? MAX_HISTORY, 1), MAX_HISTORY)
  return prisma.segmentSnapshot.findMany({ where: { organizationId, segmentId }, orderBy: { at: 'desc' }, take: limit })
}
