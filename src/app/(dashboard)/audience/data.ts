import type { ContactStatus } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { listLists } from '@/lib/contacts/lists'
import { listTags } from '@/lib/contacts/tags'
import { bucketKeys, defaultBucket, type Bucket, type Range } from './buckets'

const DAY = 86_400_000

/** Enough tags to fill the panel; the tags page is the full list. */
const TOP_TAGS = 8

type BucketRow = { bucket: Date; added: number }

export async function getAudienceStats(organizationId: string, opts: { range?: Range; bucket?: Bucket } = {}, now = new Date()) {
  const range = opts.range ?? 30
  const bucket = opts.bucket ?? defaultBucket(range)
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const since = new Date(today.getTime() - (range - 1) * DAY)
  const priorSince = new Date(since.getTime() - range * DAY)
  const [total, statusRows, added, addedPrior, bucketRows, lists, tags, segments, forms, surveys, recent] = await Promise.all([
    prisma.contact.count({ where: { organizationId } }),
    prisma.contact.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } }),
    prisma.contact.count({ where: { organizationId, createdAt: { gte: since } } }),
    prisma.contact.count({ where: { organizationId, createdAt: { gte: priorSince, lt: since } } }),
    // date_trunc's week is Monday-based, which is what `bucketStart` assumes. The first bucket can
    // be partial: it is only counted from `since`, not from the start of its week or month.
    prisma.$queryRaw<BucketRow[]>`
      SELECT date_trunc(${bucket}, "createdAt") AS bucket, COUNT(*)::int AS added
      FROM "Contact"
      WHERE "organizationId" = ${organizationId} AND "createdAt" >= ${since}
      GROUP BY 1
    `,
    listLists(organizationId),
    listTags(organizationId, TOP_TAGS),
    prisma.segment.count({ where: { organizationId } }),
    prisma.form.count({ where: { organizationId } }),
    prisma.survey.count({ where: { organizationId } }),
    prisma.contact.findMany({ where: { organizationId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 6 }),
  ])
  const byBucket = new Map(bucketRows.map((r) => [r.bucket.toISOString().slice(0, 10), r.added]))
  const keys = bucketKeys(since, today, bucket)
  const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, r._count._all])) as Partial<Record<ContactStatus, number>>
  return {
    total,
    byStatus,
    added,
    addedPrior,
    range,
    bucket,
    series: keys.map((key) => ({ key, added: byBucket.get(key) ?? 0 })),
    lists,
    tags,
    segments,
    forms,
    surveys,
    recent,
  }
}
