import Link from 'next/link'
import { format } from 'date-fns'
import { ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Mail, Megaphone, Upload, Workflow, type LucideIcon } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { requireOrg } from '@/lib/auth/current-user'
import { prisma } from '@/lib/db/prisma'
import { getCampaignStats, percent } from '@/lib/campaigns/stats'
import { getSetupGuide, guideComplete } from '@/lib/setup-guide'
import { getDashboard, getSetupStatus, RANGES, type PeriodCounts, type Range } from '@/lib/stats'
import { cn } from '@/lib/utils'
import { SentChart } from './sent-chart'
import { SetupGuide } from './setup-guide'

const QUICK_ACTIONS: Array<{ href: string; label: string; icon: LucideIcon }> = [
  { href: '/campaigns/new', label: 'Create email', icon: Mail },
  { href: '/contacts/import', label: 'Import contacts', icon: Upload },
  { href: '/automations/new', label: 'Create an automation', icon: Workflow },
]

type Metric = { label: string; value: string; delta: number | null; lowerIsBetter?: boolean; detail?: string }

/** Change against the previous period: percentage points for rates, percent for counts. */
function change(now: number, before: number): number | null {
  return before === 0 ? null : (now - before) / before
}
function pointChange(part: number, whole: number, prevPart: number, prevWhole: number): number | null {
  return prevWhole === 0 || whole === 0 ? null : part / whole - prevPart / prevWhole
}

function metrics(c: PeriodCounts, p: PeriodCounts): Metric[] {
  return [
    { label: 'Emails sent', value: c.sent.toLocaleString(), delta: change(c.sent, p.sent) },
    { label: 'Open rate', value: percent(c.opened, c.sent), delta: pointChange(c.opened, c.sent, p.opened, p.sent), detail: `${c.opened.toLocaleString()} opened` },
    { label: 'Click rate', value: percent(c.clicked, c.sent), delta: pointChange(c.clicked, c.sent, p.clicked, p.sent), detail: `${c.clicked.toLocaleString()} clicked` },
    { label: 'Bounce rate', value: percent(c.bounced + c.complained, c.sent), delta: pointChange(c.bounced + c.complained, c.sent, p.bounced + p.complained, p.sent), lowerIsBetter: true, detail: `${c.bounced} bounced, ${c.complained} complaints` },
    { label: 'New contacts', value: c.contacts.toLocaleString(), delta: change(c.contacts, p.contacts) },
  ]
}

function Delta({ metric, isRate, days }: { metric: Metric; isRate: boolean; days: number }) {
  if (metric.delta === null || Math.abs(metric.delta) < 0.0005) return <span className="text-xs text-muted-foreground">No change vs previous {days} days</span>
  const up = metric.delta > 0
  const good = up !== Boolean(metric.lowerIsBetter)
  const Icon = up ? ArrowUpRight : ArrowDownRight
  const amount = isRate ? `${(Math.abs(metric.delta) * 100).toFixed(1)} pts` : `${Math.round(Math.abs(metric.delta) * 100)}%`
  return (
    <span className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
      <span className={cn('inline-flex items-center gap-0.5 rounded px-1 font-medium whitespace-nowrap', good ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200')}>
        <Icon className="size-3" aria-label={up ? 'Up' : 'Down'} />{amount}
      </span>
      vs previous {days} days
    </span>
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
  const tiles = metrics(dashboard.current, dashboard.previous)

  return (
    <>
      <PageHeader title="Overview" />
      <div className="space-y-8">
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
          <Card>
            <CardHeader><CardTitle>Emails sent per day</CardTitle></CardHeader>
            <CardContent>
              {hasSent ? <SentChart data={dashboard.perDay} /> : <EmptyState icon={BarChart3} title={`No emails sent in the last ${days} days.`} />}
            </CardContent>
          </Card>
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
