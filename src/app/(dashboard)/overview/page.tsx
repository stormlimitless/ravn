import Link from 'next/link'
import { BarChart3, Mail, Upload, Workflow, type LucideIcon } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { requireOrg } from '@/lib/auth/current-user'
import { getSetupGuide, guideComplete } from '@/lib/setup-guide'
import { getOverviewStats, type Counts } from '@/lib/stats'
import { SentChart } from './sent-chart'
import { SetupGuide } from './setup-guide'

const QUICK_ACTIONS: Array<{ href: string; label: string; icon: LucideIcon }> = [
  { href: '/campaigns/new', label: 'Create email', icon: Mail },
  { href: '/contacts/import', label: 'Import contacts', icon: Upload },
  { href: '/automations/new', label: 'Create an automation', icon: Workflow },
]

function Stat({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <Card><CardHeader className="pb-2"><CardDescription>{label}</CardDescription><CardTitle className="text-2xl tabular-nums sm:text-3xl">{value}</CardTitle></CardHeader>{sub && <CardContent className="text-xs text-muted-foreground">{sub}</CardContent>}</Card>
  )
}

function rate(part: number, whole: number) {
  return whole === 0 ? '0.0%' : `${((part / whole) * 100).toFixed(1)}%`
}

function StatRow({ counts, label }: { counts: Counts; label: string }) {
  return (
    <div>
      <h2 className="text-sm font-medium text-muted-foreground mb-2">{label}</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label="Sent" value={counts.sent} />
        <Stat label="Delivered" value={counts.delivered} sub={rate(counts.delivered, counts.sent)} />
        <Stat label="Bounced" value={counts.bounced} sub={rate(counts.bounced, counts.sent)} />
        <Stat label="Complaints" value={counts.complained} sub={rate(counts.complained, counts.sent)} />
      </div>
    </div>
  )
}

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ guide?: string | string[] }> }) {
  const { org, user } = await requireOrg()
  const stats = await getOverviewStats(org.id)
  const sections = await getSetupGuide(org.id, stats.setup)
  const raw = (await searchParams).guide
  const wanted = Array.isArray(raw) ? raw[0] : raw
  // An unknown ?guide= falls back to the first section rather than rendering nothing.
  const active = sections.find((s) => s.id === wanted) ?? sections[0]
  const hasSent = stats.perDay.some((d) => d.sent > 0)
  // A name is required at signup but only trimmed, so it can still be blank.
  const firstName = user.name.trim().split(' ')[0] || user.email.split('@')[0]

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

        <StatRow counts={stats.last7} label="Last 7 days" />
        <StatRow counts={stats.last30} label="Last 30 days" />
        <div>
          <h2 className="text-sm font-medium text-muted-foreground mb-2">Sent per day, last 14 days</h2>
          {hasSent ? <SentChart data={stats.perDay} /> : <EmptyState icon={BarChart3} title="No messages sent in the last 14 days." />}
        </div>
      </div>
    </>
  )
}
