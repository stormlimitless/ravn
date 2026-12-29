import Link from 'next/link'
import { format } from 'date-fns'
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Mail, Megaphone, ShieldAlert, Upload, Workflow, type LucideIcon } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { requireOrg } from '@/lib/auth/current-user'
import { prisma } from '@/lib/db/prisma'
import { getCampaignStats, percent } from '@/lib/campaigns/stats'
import { getSetupGuide, guideComplete } from '@/lib/setup-guide'
import { getDashboard, getSetupStatus, healthIssues, RANGES, type GrowthPoint, type HealthIssue, type PeriodCounts, type Range } from '@/lib/stats'
import { cn } from '@/lib/utils'
import { AudienceChart } from './audience-chart'
import { SentChart } from './sent-chart'
import { SetupGuide } from './setup-guide'

const QUICK_ACTIONS: Array<{ href: string; label: string; icon: LucideIcon }> = [
  { href: '/campaigns/new', label: 'Create email', icon: Mail },
  { href: '/contacts/import', label: 'Import contacts', icon: Upload },
  { href: '/automations/new', label: 'Create an automation', icon: Workflow },
]

type Metric = { label: string; value: string; delta: number | null; lowerIsBetter?: boolean; detail?: string; since?: boolean }

/** Change against the previous period: percentage points for rates, percent for counts. */
function change(now: number, before: number): number | null {
  return before === 0 ? null : (now - before) / before
}
function pointChange(part: number, whole: number, prevPart: number, prevWhole: number): number | null {
  return prevWhole === 0 || whole === 0 ? null : part / whole - prevPart / prevWhole
}

function metrics(c: PeriodCounts, p: PeriodCounts, active: number, growth: GrowthPoint[]): Metric[] {
  const before = growth[0].total - growth[0].added
  return [
    { label: 'Active subscribers', value: active.toLocaleString(), delta: change(growth[growth.length - 1].total, before), detail: `${c.contacts.toLocaleString()} new contacts`, since: true },
    { label: 'Emails sent', value: c.sent.toLocaleString(), delta: change(c.sent, p.sent) },
    { label: 'Open rate', value: percent(c.opened, c.sent), delta: pointChange(c.opened, c.sent, p.opened, p.sent), detail: `${c.opened.toLocaleString()} opened` },
    { label: 'Click rate', value: percent(c.clicked, c.sent), delta: pointChange(c.clicked, c.sent, p.clicked, p.sent), detail: `${c.clicked.toLocaleString()} clicked` },
    { label: 'Bounce rate', value: percent(c.bounced + c.complained, c.sent), delta: pointChange(c.bounced + c.complained, c.sent, p.bounced + p.complained, p.sent), lowerIsBetter: true, detail: `${c.bounced} bounced, ${c.complained} complaints` },
  ]
}

function Delta({ metric, isRate, days }: { metric: Metric; isRate: boolean; days: number }) {
  const against = metric.since ? `contacts in ${days} days` : `vs previous ${days} days`
  if (metric.delta === null || Math.abs(metric.delta) < 0.0005) return <span className="text-xs text-muted-foreground">{metric.since ? `No change in ${days} days` : `No change vs previous ${days} days`}</span>
  const up = metric.delta > 0
  const good = up !== Boolean(metric.lowerIsBetter)
  const Icon = up ? ArrowUpRight : ArrowDownRight
  const amount = isRate ? `${(Math.abs(metric.delta) * 100).toFixed(1)} pts` : `${Math.round(Math.abs(metric.delta) * 100)}%`
  return (
    <span className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
      <span className={cn('inline-flex items-center gap-0.5 rounded px-1 font-medium whitespace-nowrap', good ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200')}>
        <Icon className="size-3" aria-label={up ? 'Up' : 'Down'} />{amount}
      </span>
      {against}
    </span>
  )
}

function HealthBanner({ issues }: { issues: HealthIssue[] }) {
  const critical = issues[0].level === 'critical'
  return (
    <section
      aria-label="Deliverability"
      className={cn(
        'rounded-lg border px-4 py-3',
        critical ? 'border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100' : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100',
      )}
    >
      <ul className="divide-y divide-current/10">
        {issues.map((issue) => {
          const Icon = issue.level === 'critical' ? ShieldAlert : AlertTriangle
          return (
            <li key={issue.title} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
              <Icon className="size-4 shrink-0" aria-label={issue.level === 'critical' ? 'Critical' : 'Warning'} />
              <div className="min-w-0 flex-1 text-sm">
                <span className="font-medium">{issue.title}.</span> <span className="opacity-80">{issue.detail}</span>
              </div>
              <Link href={issue.href} className="text-sm font-medium whitespace-nowrap underline underline-offset-2">{issue.action}</Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ guide?: string | string[]; range?: string }> }) {
  const { org, user } = await requireOrg()
  const params = await searchParams
  const days = (RANGES.find((r) => String(r) === params.range) ?? 30) as Range
  const [dashboard, setup, recent] = await Promise.all([
    getDashboard(org.id, days),
    getSetupStatus(org.id),
    prisma.campaign.findMany({ where: { organizationId: org.id, state: { in: ['sent', 'sending'] } }, orderBy: [{ completedAt: { sort: 'desc', nulls: 'first' } }, { startedAt: 'desc' }], take: 5, select: { id: true, name: true, state: true, completedAt: true, startedAt: true } }),
  ])
  const [sections, recentStats] = await Promise.all([getSetupGuide(org.id, setup), getCampaignStats(org.id, recent.map((c) => c.id))])
  const raw = params.guide
  const wanted = Array.isArray(raw) ? raw[0] : raw
  // An unknown ?guide= falls back to the first section rather than rendering nothing.
  const active = sections.find((s) => s.id === wanted) ?? sections[0]
  const hasSent = dashboard.perDay.some((d) => d.sent > 0)
  // A name is required at signup but only trimmed, so it can still be blank.
  const firstName = user.name.trim().split(' ')[0] || user.email.split('@')[0]
  const tiles = metrics(dashboard.current, dashboard.previous, dashboard.active, dashboard.growth)
  const issues = healthIssues(setup, dashboard.current, days)
  const hasContacts = dashboard.growth[dashboard.growth.length - 1].total > 0

  return (
    <>
      <PageHeader title="Overview" />
      <div className="space-y-8">
        {issues.length > 0 && <HealthBanner issues={issues} />}
        {!guideComplete(sections) && (
          <div>
            <p className="mb-4 text-base">
              <span className="font-semibold">Welcome, {firstName}!</span> <span className="text-muted-foreground">Let’s work through your setup guide.</span>
            </p>
            <SetupGuide sections={sections} active={active} />
          </div>
        )}

        <div>
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Quick actions</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {QUICK_ACTIONS.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className="flex items-center justify-center gap-2 rounded-lg border bg-card px-4 py-3 text-sm font-medium shadow-sm hover:bg-muted">
                <Icon className="size-4 text-muted-foreground" />
                {label}
              </Link>
            ))}
          </div>
        </div>

        <section aria-labelledby="performance" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="performance" className="font-heading text-lg font-semibold">Performance</h2>
            <nav aria-label="Date range" className="inline-flex rounded-lg bg-muted p-1">
              {RANGES.map((r) => (
                <Link key={r} href={`/overview?range=${r}`} scroll={false} aria-current={r === days ? 'page' : undefined} className={cn('rounded-md px-3 py-1 text-sm font-medium transition-colors', r === days ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                  {r} days
                </Link>
              ))}
            </nav>
          </div>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
            {tiles.map((m) => (
              <Card key={m.label} className="gap-1 py-4">
                <CardContent className="space-y-1 px-4">
                  <p className="text-sm text-muted-foreground">{m.label}</p>
                  <p className="font-heading text-2xl font-semibold tabular-nums sm:text-3xl">{m.value}</p>
                  {m.detail && <p className="text-xs text-muted-foreground">{m.detail}</p>}
                  <Delta metric={m} isRate={m.label.endsWith('rate')} days={days} />
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Emails sent per day</CardTitle></CardHeader>
              <CardContent>
                {hasSent ? <SentChart data={dashboard.perDay} /> : <EmptyState icon={BarChart3} title={`No emails sent in the last ${days} days.`} />}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Audience growth</CardTitle>
                <Link href="/audience" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">Audience <ArrowRight className="size-3.5" /></Link>
              </CardHeader>
              <CardContent>
                {hasContacts ? <AudienceChart data={dashboard.growth} /> : <EmptyState icon={Upload} title="No contacts yet." action={<Link href="/contacts/import" className="text-sm font-medium hover:underline">Import contacts</Link>} />}
              </CardContent>
            </Card>
          </div>
        </section>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent campaigns</CardTitle>
            <Link href="/campaigns" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">All campaigns <ArrowRight className="size-3.5" /></Link>
          </CardHeader>
          <CardContent>
            {recent.length === 0 ? (
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <Megaphone className="size-4" />
                <span>No campaigns sent yet.</span>
                <Link href="/campaigns/new" className="font-medium text-foreground hover:underline">Create your first campaign</Link>
              </div>
            ) : (
              <ul className="divide-y">
                {recent.map((c) => {
                  const s = recentStats.get(c.id)!
                  const when = c.completedAt ?? c.startedAt
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
                      <div className="min-w-0 flex-1">
                        <Link href={`/campaigns/${c.id}`} className="block truncate font-medium hover:underline">{c.name}</Link>
                        <p className="text-xs text-muted-foreground">{c.state === 'sending' ? 'Sending now' : when ? `Sent ${format(when, 'MMM d, yyyy')}` : 'Sent'}</p>
                      </div>
                      <dl className="flex gap-6 text-sm tabular-nums">
                        <div><dt className="text-xs text-muted-foreground">Sent</dt><dd>{s.sent.toLocaleString()}</dd></div>
                        <div><dt className="text-xs text-muted-foreground">Opened</dt><dd>{percent(s.opened, s.sent)}</dd></div>
                        <div><dt className="text-xs text-muted-foreground">Clicked</dt><dd>{percent(s.clicked, s.sent)}</dd></div>
                      </dl>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}
