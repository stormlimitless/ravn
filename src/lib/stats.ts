import { prisma } from '@/lib/db/prisma'

export type Counts = { sent: number; delivered: number; bounced: number; complained: number; failed: number }
const REACHED_SES = ['sent', 'delivered', 'bounced', 'complained'] as const

async function counts(organizationId: string, since: Date, until: Date): Promise<Counts> {
  const rows = await prisma.message.groupBy({ by: ['state'], where: { organizationId, createdAt: { gte: since, lte: until } }, _count: { _all: true } })
  const by = Object.fromEntries(rows.map((r) => [r.state, r._count._all])) as Partial<Record<string, number>>
  return {
    sent: REACHED_SES.reduce((n, s) => n + (by[s] ?? 0), 0),
    delivered: by.delivered ?? 0,
    bounced: by.bounced ?? 0,
    complained: by.complained ?? 0,
    failed: by.failed ?? 0,
  }
}

type DayRow = { day: Date; sent: number; bounced: number; complained: number }

async function perDayCounts(organizationId: string, since: Date, until: Date): Promise<DayRow[]> {
  return prisma.$queryRaw<DayRow[]>`
    SELECT date_trunc('day', "createdAt" AT TIME ZONE 'UTC') AS day,
           COUNT(*)::int AS sent,
           COUNT(*) FILTER (WHERE state = 'bounced')::int AS bounced,
           COUNT(*) FILTER (WHERE state = 'complained')::int AS complained
    FROM "Message"
    WHERE "organizationId" = ${organizationId}
      AND "createdAt" >= ${since}
      AND "createdAt" <= ${until}
      AND state IN ('sent', 'delivered', 'bounced', 'complained')
    GROUP BY 1
  `
}

export async function getOverviewStats(organizationId: string, now = new Date()) {
  const day = 86_400_000
  const start14 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 13 * day)
  const [last7, last30, dayRows, credential, identity, config] = await Promise.all([
    counts(organizationId, new Date(now.getTime() - 7 * day), now),
    counts(organizationId, new Date(now.getTime() - 30 * day), now),
    perDayCounts(organizationId, start14, now),
    prisma.awsCredential.findUnique({ where: { organizationId }, select: { id: true } }),
    prisma.sendingIdentity.findFirst({ where: { organizationId, status: 'verified' }, select: { id: true } }),
    prisma.sesConfiguration.findUnique({ where: { organizationId }, select: { status: true } }),
  ])
  const byDay = new Map(dayRows.map((r) => [r.day.toISOString().slice(0, 10), r]))
  const perDay = Array.from({ length: 14 }, (_, i) => {
    const key = new Date(start14.getTime() + i * day).toISOString().slice(0, 10)
    const row = byDay.get(key)
    return { day: key, sent: row?.sent ?? 0, bounced: row?.bounced ?? 0, complained: row?.complained ?? 0 }
  })
  return {
    last7,
    last30,
    perDay,
    setup: { awsConnected: !!credential || !!process.env.AWS_REGION, identityVerified: !!identity, eventsConfirmed: config?.status === 'confirmed' },
  }
}
