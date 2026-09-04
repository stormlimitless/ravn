import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { requireOrg } from '@/lib/auth/current-user'
import { getOverviewStats, type Counts } from '@/lib/stats'

function Stat({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <Card><CardHeader className="pb-2"><CardDescription>{label}</CardDescription><CardTitle className="text-3xl tabular-nums">{value}</CardTitle></CardHeader>{sub && <CardContent className="text-xs text-muted-foreground">{sub}</CardContent>}</Card>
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

export default async function OverviewPage() {
  const { org } = await requireOrg()
  const stats = await getOverviewStats(org.id)
  const max = Math.max(1, ...stats.perDay.map((d) => d.sent))
  const setupDone = stats.setup.awsConnected && stats.setup.identityVerified && stats.setup.eventsConfirmed
  return (
    <>
      <PageHeader title="Overview" />
      {!setupDone && (
        <Card className="mb-6">
          <CardHeader><CardTitle>Finish setup</CardTitle><CardDescription>Three steps before ravn can send and track email.</CardDescription></CardHeader>
          <CardContent className="grid md:grid-cols-3 gap-3 text-sm">
            <Link href="/settings" className="rounded border p-3 hover:bg-muted">{stats.setup.awsConnected ? '✓' : '1.'} Connect AWS credentials</Link>
            <Link href="/ses" className="rounded border p-3 hover:bg-muted">{stats.setup.identityVerified ? '✓' : '2.'} Verify a sending domain</Link>
            <Link href="/ses" className="rounded border p-3 hover:bg-muted">{stats.setup.eventsConfirmed ? '✓' : '3.'} Enable event publishing</Link>
          </CardContent>
        </Card>
      )}
      <div className="space-y-8">
        <StatRow counts={stats.last7} label="Last 7 days" />
        <StatRow counts={stats.last30} label="Last 30 days" />
        <div>
          <h2 className="text-sm font-medium text-muted-foreground mb-2">Sent per day, last 14 days</h2>
          <div className="flex items-end gap-1 h-32 rounded border p-3">
            {stats.perDay.map((d) => (
              <div key={d.day} title={`${d.day}: ${d.sent} sent, ${d.bounced} bounced, ${d.complained} complaints`} className="flex-1 flex flex-col justify-end gap-px">
                <div className="bg-rose-400 rounded-t-sm" style={{ height: `${((d.bounced + d.complained) / max) * 100}%` }} />
                <div className="bg-sky-500 rounded-sm" style={{ height: `${((d.sent - d.bounced - d.complained) / max) * 100}%` }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
