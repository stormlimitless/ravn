import { prisma } from '@/lib/db/prisma'

export const RANGES = [7, 30, 90] as const
export type Range = (typeof RANGES)[number]

export type PeriodCounts = { sent: number; delivered: number; opened: number; clicked: number; bounced: number; complained: number; failed: number; contacts: number }
export type DayPoint = { day: string; sent: number; opened: number; clicked: number; bounced: number; complained: number }
export type GrowthPoint = { day: string; total: number; added: number }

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

/** Contacts on file at the end of each day: the count before the range plus each day's additions. */
async function growth(organizationId: string, start: Date, until: Date, days: number): Promise<GrowthPoint[]> {
  const [before, rows] = await Promise.all([
    prisma.contact.count({ where: { organizationId, createdAt: { lt: start } } }),
    prisma.$queryRaw<Array<{ day: Date; added: number }>>`
      SELECT date_trunc('day', "createdAt") AS day, COUNT(*)::int AS added
      FROM "Contact"
      WHERE "organizationId" = ${organizationId} AND "createdAt" >= ${start} AND "createdAt" < ${until}
      GROUP BY 1`,
  ])
  const byDay = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), r.added]))
  let total = before
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(start.getTime() + i * DAY).toISOString().slice(0, 10)
    const added = byDay.get(day) ?? 0
    total += added
    return { day, total, added }
  })
}

/** Totals for the last `days` days next to the `days` before them, and one point per UTC day. */
export async function getDashboard(organizationId: string, days: Range, now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (days - 1) * DAY)
  const previousStart = new Date(start.getTime() - days * DAY)
  const end = new Date(now.getTime() + 1)
  const [current, previous, points, audience, active] = await Promise.all([
    period(organizationId, start, end),
    period(organizationId, previousStart, start),
    perDay(organizationId, start, end, days),
    growth(organizationId, start, end, days),
    prisma.contact.count({ where: { organizationId, status: 'active' } }),
  ])
  return { current, previous, perDay: points, growth: audience, active }
}

export async function getSetupStatus(organizationId: string) {
  const [credential, identity, failed, config] = await Promise.all([
    prisma.awsCredential.findUnique({ where: { organizationId }, select: { id: true } }),
    prisma.sendingIdentity.findFirst({ where: { organizationId, status: 'verified' }, select: { id: true } }),
    prisma.sendingIdentity.findFirst({ where: { organizationId, status: 'failed' }, select: { value: true } }),
    prisma.sesConfiguration.findUnique({ where: { organizationId }, select: { status: true } }),
  ])
  return {
    awsConnected: !!credential || !!process.env.AWS_REGION,
    identityVerified: !!identity,
    failedIdentity: failed?.value ?? null,
    eventsConfirmed: config?.status === 'confirmed',
  }
}

export type SetupStatus = Awaited<ReturnType<typeof getSetupStatus>>
export type HealthIssue = { level: 'warning' | 'critical'; title: string; detail: string; href: string; action: string }

// Amazon SES reviews an account at a 5% bounce or 0.1% complaint rate; warn well before that.
export const BOUNCE_WARN = 0.02
export const COMPLAINT_WARN = 0.001
// Below this many sends a single bounce would swing the rate past the threshold.
const MIN_SAMPLE = 50

/** What threatens deliverability right now, worst first. Silent until sending is set up. */
export function healthIssues(setup: SetupStatus, counts: PeriodCounts, days: number): HealthIssue[] {
  if (!setup.awsConnected) return []
  const issues: HealthIssue[] = []
  if (setup.failedIdentity) {
    issues.push({ level: 'critical', title: `${setup.failedIdentity} failed verification`, detail: 'Mail from it is rejected until its DNS records check out again.', href: '/ses', action: 'Check DNS records' })
  } else if (!setup.identityVerified) {
    issues.push({ level: 'warning', title: 'No verified sending domain', detail: 'Add the DNS records for your domain so campaigns can go out.', href: '/ses', action: 'Verify a domain' })
  }
  if (counts.sent >= MIN_SAMPLE) {
    const complaints = counts.complained / counts.sent
    const bounces = counts.bounced / counts.sent
    if (complaints > COMPLAINT_WARN) {
      issues.push({ level: 'critical', title: `Complaint rate is ${(complaints * 100).toFixed(2)}%`, detail: `Over the last ${days} days. Amazon SES may pause sending above 0.1%; send only to people who asked for your email.`, href: '/messages?state=complained', action: 'See complaints' })
    }
    if (bounces > BOUNCE_WARN) {
      issues.push({ level: bounces >= 0.05 ? 'critical' : 'warning', title: `Bounce rate is ${(bounces * 100).toFixed(1)}%`, detail: `Over the last ${days} days. Keep it under 2% by cleaning old lists before you send.`, href: '/messages?state=bounced', action: 'See bounces' })
    }
  }
  if (setup.identityVerified && !setup.eventsConfirmed) {
    issues.push({ level: 'warning', title: 'Bounce and complaint tracking is off', detail: 'Without delivery events ravn cannot suppress bad addresses automatically.', href: '/ses', action: 'Finish SES setup' })
  }
  return issues.sort((a, b) => (a.level === b.level ? 0 : a.level === 'critical' ? -1 : 1))
}
