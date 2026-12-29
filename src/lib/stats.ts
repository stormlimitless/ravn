import { prisma } from '@/lib/db/prisma'

export const RANGES = [7, 30, 90] as const
export type Range = (typeof RANGES)[number]

export type PeriodCounts = { sent: number; delivered: number; opened: number; clicked: number; bounced: number; complained: number; failed: number; contacts: number }
export type DayPoint = { day: string; sent: number; opened: number; clicked: number; bounced: number; complained: number }

const DAY = 86_400_000

async function period(organizationId: string, since: Date, until: Date): Promise<PeriodCounts> {
  const [[row], contacts] = await Promise.all([
    prisma.$queryRaw<Array<Omit<PeriodCounts, 'contacts'>>>`
      SELECT COUNT(*) FILTER (WHERE m.state IN ('sent', 'delivered', 'bounced', 'complained'))::int AS sent,
             COUNT(*) FILTER (WHERE m.state = 'delivered')::int AS delivered,
             COUNT(*) FILTER (WHERE m.state = 'bounced')::int AS bounced,
             COUNT(*) FILTER (WHERE m.state = 'complained')::int AS complained,
             COUNT(*) FILTER (WHERE m.state = 'failed')::int AS failed,
             COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "MessageEvent" e WHERE e."messageId" = m.id AND e.type = 'open' AND NOT e.automated))::int AS opened,
             COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "MessageEvent" e WHERE e."messageId" = m.id AND e.type = 'click' AND NOT e.automated))::int AS clicked
      FROM "Message" m
      WHERE m."organizationId" = ${organizationId} AND m."createdAt" >= ${since} AND m."createdAt" < ${until}`,
    prisma.contact.count({ where: { organizationId, createdAt: { gte: since, lt: until } } }),
  ])
  return { ...row, contacts }
}

async function perDay(organizationId: string, start: Date, until: Date, days: number): Promise<DayPoint[]> {
  const rows = await prisma.$queryRaw<Array<Omit<DayPoint, 'day'> & { day: Date }>>`
    SELECT date_trunc('day', m."createdAt") AS day,
           COUNT(*)::int AS sent,
           COUNT(*) FILTER (WHERE m.state = 'bounced')::int AS bounced,
           COUNT(*) FILTER (WHERE m.state = 'complained')::int AS complained,
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "MessageEvent" e WHERE e."messageId" = m.id AND e.type = 'open' AND NOT e.automated))::int AS opened,
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "MessageEvent" e WHERE e."messageId" = m.id AND e.type = 'click' AND NOT e.automated))::int AS clicked
    FROM "Message" m
    WHERE m."organizationId" = ${organizationId}
      AND m."createdAt" >= ${start} AND m."createdAt" < ${until}
      AND m.state IN ('sent', 'delivered', 'bounced', 'complained')
    GROUP BY 1`
  const byDay = new Map(rows.map(({ day, ...r }) => [day.toISOString().slice(0, 10), r]))
  return Array.from({ length: days }, (_, i) => {
    const key = new Date(start.getTime() + i * DAY).toISOString().slice(0, 10)
    return { day: key, sent: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, ...byDay.get(key) }
  })
}

/** Totals for the last `days` days next to the `days` before them, and one point per UTC day. */
export async function getDashboard(organizationId: string, days: Range, now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (days - 1) * DAY)
  const previousStart = new Date(start.getTime() - days * DAY)
  const end = new Date(now.getTime() + 1)
  const [current, previous, points] = await Promise.all([
    period(organizationId, start, end),
    period(organizationId, previousStart, start),
    perDay(organizationId, start, end, days),
  ])
  return { current, previous, perDay: points }
}

export async function getSetupStatus(organizationId: string) {
  const [credential, identity, config] = await Promise.all([
    prisma.awsCredential.findUnique({ where: { organizationId }, select: { id: true } }),
    prisma.sendingIdentity.findFirst({ where: { organizationId, status: 'verified' }, select: { id: true } }),
    prisma.sesConfiguration.findUnique({ where: { organizationId }, select: { status: true } }),
  ])
  return { awsConnected: !!credential || !!process.env.AWS_REGION, identityVerified: !!identity, eventsConfirmed: config?.status === 'confirmed' }
}
