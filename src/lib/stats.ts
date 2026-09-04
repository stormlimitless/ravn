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

export async function getOverviewStats(organizationId: string, now = new Date()) {
  const day = 86_400_000
  const start14 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 13 * day)
  const [last7, last30, recent, credential, identity, config] = await Promise.all([
    counts(organizationId, new Date(now.getTime() - 7 * day), now),
    counts(organizationId, new Date(now.getTime() - 30 * day), now),
    prisma.message.findMany({ where: { organizationId, createdAt: { gte: start14, lte: now }, state: { in: [...REACHED_SES] } }, select: { createdAt: true, state: true } }),
    prisma.awsCredential.findUnique({ where: { organizationId }, select: { id: true } }),
    prisma.sendingIdentity.findFirst({ where: { organizationId, status: 'verified' }, select: { id: true } }),
    prisma.sesConfiguration.findUnique({ where: { organizationId }, select: { status: true } }),
  ])
  const perDay = Array.from({ length: 14 }, (_, i) => ({ day: new Date(start14.getTime() + i * day).toISOString().slice(0, 10), sent: 0, bounced: 0, complained: 0 }))
  for (const m of recent) {
    const bucket = perDay.find((d) => d.day === m.createdAt.toISOString().slice(0, 10))
    if (!bucket) continue
    bucket.sent++
    if (m.state === 'bounced') bucket.bounced++
    if (m.state === 'complained') bucket.complained++
  }
  return {
    last7,
    last30,
    perDay,
    setup: { awsConnected: !!credential || !!process.env.AWS_REGION, identityVerified: !!identity, eventsConfirmed: config?.status === 'confirmed' },
  }
}
