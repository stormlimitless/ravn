import type { ContactStatus } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { listLists } from '@/lib/contacts/lists'
import { listTags } from '@/lib/contacts/tags'

const DAY = 86_400_000
export const WINDOW_DAYS = 30

type DayRow = { day: Date; added: number }

export async function getAudienceStats(organizationId: string, now = new Date()) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const since = new Date(today.getTime() - (WINDOW_DAYS - 1) * DAY)
  const priorSince = new Date(since.getTime() - WINDOW_DAYS * DAY)
  const [total, statusRows, added, addedPrior, dayRows, lists, tags, segments, forms, surveys, recent] = await Promise.all([
    prisma.contact.count({ where: { organizationId } }),
    prisma.contact.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } }),
    prisma.contact.count({ where: { organizationId, createdAt: { gte: since } } }),
    prisma.contact.count({ where: { organizationId, createdAt: { gte: priorSince, lt: since } } }),
    prisma.$queryRaw<DayRow[]>`
      SELECT date_trunc('day', "createdAt") AS day, COUNT(*)::int AS added
      FROM "Contact"
      WHERE "organizationId" = ${organizationId} AND "createdAt" >= ${since}
      GROUP BY 1
    `,
    listLists(organizationId),
    listTags(organizationId),
    prisma.segment.count({ where: { organizationId } }),
    prisma.form.count({ where: { organizationId } }),
    prisma.survey.count({ where: { organizationId } }),
    prisma.contact.findMany({ where: { organizationId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 6 }),
  ])
  const byDay = new Map(dayRows.map((r) => [r.day.toISOString().slice(0, 10), r.added]))
  const perDay = Array.from({ length: WINDOW_DAYS }, (_, i) => byDay.get(new Date(since.getTime() + i * DAY).toISOString().slice(0, 10)) ?? 0)
  const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, r._count._all])) as Partial<Record<ContactStatus, number>>
  return { total, byStatus, added, addedPrior, perDay, lists, tags, segments, forms, surveys, recent }
}
