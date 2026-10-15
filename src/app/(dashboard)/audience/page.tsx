import Link from 'next/link'
import { ClipboardList, Filter, List as ListIcon, MessageSquare, Tag, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ContactStatus } from '@prisma/client'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { Sparkline } from '@/components/sparkline'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { getAudienceStats, WINDOW_DAYS } from './data'

const STATUSES: ContactStatus[] = ['active', 'unsubscribed', 'bounced', 'complained']
const TOP_TAGS = 8

function Stat({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <Card><CardHeader className="pb-2"><CardDescription>{label}</CardDescription><CardTitle className="text-3xl tabular-nums">{value}</CardTitle></CardHeader>{sub && <CardContent className="text-xs text-muted-foreground">{sub}</CardContent>}</Card>
  )
}

function SectionCard({ href, label, count, icon: Icon, hint }: { href: string; label: string; count: number; icon: LucideIcon; hint: string }) {
  return (
    <Link href={href} className="block">
      <Card className="h-full hover:bg-muted">
        <CardHeader className="pb-2"><CardDescription>{label}</CardDescription><CardTitle className="text-2xl tabular-nums">{count}</CardTitle><CardAction><Icon className="size-4 text-muted-foreground" /></CardAction></CardHeader>
        <CardContent className="text-xs text-muted-foreground">{hint}</CardContent>
      </Card>
    </Link>
  )
}

function rate(part: number, whole: number) {
  return whole === 0 ? '0.0%' : `${((part / whole) * 100).toFixed(1)}%`
}

function growth(added: number, prior: number) {
  if (prior === 0) return added === 0 ? `None in the previous ${WINDOW_DAYS} days either` : `Up from none in the previous ${WINDOW_DAYS} days`
  const pct = ((added - prior) / prior) * 100
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(0)}% vs the previous ${WINDOW_DAYS} days (${prior})`
}

export default async function AudiencePage() {
  const { org } = await requireOrg()
  const s = await getAudienceStats(org.id)
  const subscribed = s.lists.reduce((n, l) => n + l.subscribed, 0)
  const sections = [
    { href: '/lists', label: 'Lists', count: s.lists.length, icon: ListIcon, hint: `${subscribed} subscriptions across them` },
    { href: '/segments', label: 'Segments', count: s.segments, icon: Filter, hint: 'Saved definitions of which contacts' },
    { href: '/audience/tags', label: 'Tags', count: s.tags.length, icon: Tag, hint: 'Free-form labels on a contact' },
    { href: '/forms', label: 'Signup forms', count: s.forms, icon: ClipboardList, hint: 'Hosted, embedded and popup capture' },
    { href: '/surveys', label: 'Surveys', count: s.surveys, icon: MessageSquare, hint: 'Ask contacts a few questions' },
  ]

  return (
    <>
      <PageHeader
        title="Audience"
        description="Everyone you can reach, how they arrived, and how the list is growing."
        actions={<div className="flex gap-2"><Link href="/contacts"><Button variant="outline">All contacts</Button></Link><Link href="/contacts/import"><Button>Import CSV</Button></Link></div>}
      />
      <div className="space-y-8">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Stat label="Contacts" value={s.total} sub={`${s.byStatus.active ?? 0} active`} />
          <Stat label={`Added in ${WINDOW_DAYS} days`} value={s.added} sub={growth(s.added, s.addedPrior)} />
          <Stat label="Unsubscribed" value={s.byStatus.unsubscribed ?? 0} sub={rate(s.byStatus.unsubscribed ?? 0, s.total)} />
          <Stat label="Undeliverable" value={(s.byStatus.bounced ?? 0) + (s.byStatus.complained ?? 0)} sub={`${s.byStatus.bounced ?? 0} bounced, ${s.byStatus.complained ?? 0} complained`} />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="pb-2"><CardDescription>New contacts per day, last {WINDOW_DAYS} days</CardDescription><CardTitle className="text-3xl tabular-nums">{s.added}</CardTitle></CardHeader>
            <CardContent>
              {s.added === 0 ? <EmptyState icon={Users} title={`No contacts added in the last ${WINDOW_DAYS} days.`} /> : <Sparkline values={s.perDay} label={`New contacts per day, last ${WINDOW_DAYS} days`} />}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardDescription>By status</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              {STATUSES.map((status) => (
                <Link key={status} href={`/contacts?status=${status}`} className="flex items-center justify-between gap-2 rounded px-1 py-1 text-sm hover:bg-muted">
                  <StateBadge value={status} />
                  <span className="tabular-nums">{s.byStatus[status] ?? 0}</span>
                </Link>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {sections.map((section) => <SectionCard key={section.href} {...section} />)}
        </div>

        <div className="grid gap-8 lg:grid-cols-2">
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">Top tags</h2>
              <Link href="/audience/tags" className="text-xs underline">All tags</Link>
            </div>
            {s.tags.length === 0 ? (
              <EmptyState icon={Tag} title="No tags yet. Tag a contact to group it without a list." />
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Tag</TableHead><TableHead>Contacts</TableHead></TableRow></TableHeader>
                <TableBody>
                  {s.tags.slice(0, TOP_TAGS).map((t) => (
                    <TableRow key={t.name}>
                      <TableCell><Link className="underline" href={`/contacts?tag=${encodeURIComponent(t.name)}`}>{t.name}</Link></TableCell>
                      <TableCell className="tabular-nums">{t.count}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">Recently added</h2>
              <Link href="/contacts" className="text-xs underline">All contacts</Link>
            </div>
            {s.recent.length === 0 ? (
              <EmptyState icon={Users} title="No contacts yet." action={<Link href="/contacts/import"><Button>Import CSV</Button></Link>} />
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Email</TableHead><TableHead>Status</TableHead><TableHead>Source</TableHead><TableHead>Added</TableHead></TableRow></TableHeader>
                <TableBody>
                  {s.recent.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell><Link className="underline" href={`/contacts/${c.id}`}>{c.email}</Link></TableCell>
                      <TableCell><StateBadge value={c.status} /></TableCell>
                      <TableCell className="text-xs">{c.source}</TableCell>
                      <TableCell className="text-xs">{c.createdAt.toLocaleDateString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
