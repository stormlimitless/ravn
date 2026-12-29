import Link from 'next/link'
import { format } from 'date-fns'
import { Mail, Search } from 'lucide-react'
import { Prisma, type MessageState } from '@prisma/client'
import { FilterSelect, type FilterOption } from '@/components/filter-select'
import { PageHeader } from '@/components/page-header'
import { QueryFields } from '@/components/query-fields'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'
import { cursorPage } from '@/lib/api/pagination'
import { cn } from '@/lib/utils'

const STATES: MessageState[] = ['delivered', 'sent', 'queued', 'sending', 'bounced', 'complained', 'failed']
const PAGE = 50
const DAY = 86_400_000
const PERIODS = { '24h': ['Last 24 hours', DAY], '7d': ['Last 7 days', 7 * DAY], '30d': ['Last 30 days', 30 * DAY], '90d': ['Last 90 days', 90 * DAY] } as const
type Period = keyof typeof PERIODS
const TAG_OPTIONS = 30

type Query = { state?: string; to?: string; tag?: string; period?: string; since?: string; until?: string; campaign?: string; cursor?: string }
const KEYS = ['state', 'to', 'tag', 'period', 'since', 'until', 'campaign'] as const

function periodStart(period: Period): Date {
  return new Date(Date.now() - PERIODS[period][1])
}

function day(value: string | undefined, end: boolean): Date | undefined {
  if (!value) return undefined
  const date = new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}Z`)
  return Number.isNaN(date.getTime()) ? undefined : date
}

function carry(q: Query): Record<string, string> {
  return Object.fromEntries(KEYS.flatMap((k) => (q[k] ? [[k, q[k]!]] : [])))
}

function href(q: Query, change: Partial<Query>): string {
  const params = new URLSearchParams(Object.entries({ ...carry(q), ...change }).filter(([, v]) => v) as Array<[string, string]>)
  const s = params.toString()
  return s ? `/messages?${s}` : '/messages'
}

async function messageTags(orgId: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ tag: string }>>(Prisma.sql`
    SELECT tag FROM (SELECT unnest(tags) AS tag FROM "Message" WHERE "organizationId" = ${orgId} ORDER BY "createdAt" DESC LIMIT 5000) t
    GROUP BY tag ORDER BY count(*) DESC LIMIT ${TAG_OPTIONS}`)
  return rows.map((r) => r.tag)
}

export default async function MessagesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const state = q.state && STATES.includes(q.state as MessageState) ? (q.state as MessageState) : undefined
  const period = q.period && q.period in PERIODS ? (q.period as Period) : undefined
  const since = period ? periodStart(period) : day(q.since, false)
  const until = period ? undefined : day(q.until, true)
  const custom = !period && Boolean(since || until)

  const base: Prisma.MessageWhereInput = {
    organizationId: org.id,
    ...(q.to ? { to: { has: q.to.trim().toLowerCase() } } : {}),
    ...(q.tag ? { tags: { has: q.tag } } : {}),
    ...(since || until ? { createdAt: { ...(since ? { gte: since } : {}), ...(until ? { lte: until } : {}) } } : {}),
    ...(q.campaign ? { campaignId: q.campaign } : {}),
  }
  const where: Prisma.MessageWhereInput = { ...base, ...(state ? { state } : {}) }

  const cursorValid = !q.cursor || Boolean(await prisma.message.findFirst({ where: { id: q.cursor, organizationId: org.id }, select: { id: true } }))
  const [rows, counts, tags, campaign] = await Promise.all([
    cursorValid
      ? prisma.message.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: PAGE + 1,
          ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
          select: { id: true, to: true, subject: true, state: true, tags: true, createdAt: true },
        })
      : [],
    prisma.message.groupBy({ by: ['state'], where: base, _count: { _all: true } }),
    messageTags(org.id),
    q.campaign ? prisma.campaign.findFirst({ where: { id: q.campaign, organizationId: org.id }, select: { id: true, name: true } }) : null,
  ])
  const page = cursorPage(rows, PAGE)
  const countOf = (s: MessageState) => counts.find((c) => c.state === s)?._count._all ?? 0
  const total = counts.reduce((n, c) => n + c._count._all, 0)

  const periodOptions: FilterOption[] = [
    { value: '', label: 'All time', href: href(q, { period: '', since: '', until: '', cursor: '' }) },
    ...(custom ? [{ value: 'custom', label: 'Custom range', href: href(q, {}) }] : []),
    ...(Object.keys(PERIODS) as Period[]).map((p) => ({ value: p, label: PERIODS[p][0], href: href(q, { period: p, since: '', until: '', cursor: '' }) })),
  ]
  const tagNames = q.tag && !tags.includes(q.tag) ? [q.tag, ...tags] : tags
  const tagOptions: FilterOption[] = [{ value: '', label: 'All', href: href(q, { tag: '', cursor: '' }) }, ...tagNames.map((t) => ({ value: t, label: t, href: href(q, { tag: t, cursor: '' }) }))]
  const filtered = Boolean(q.to || q.tag || period || custom || q.campaign)
  const visibleStates = STATES.filter((s) => countOf(s) > 0 || s === state)
  const tab = (label: string, value: MessageState | undefined, count: number) => (
    <Link
      key={label}
      href={href(q, { state: value ?? '', cursor: '' })}
      aria-current={state === value ? 'page' : undefined}
      className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm whitespace-nowrap capitalize transition-colors', state === value ? 'border-foreground bg-foreground text-background' : 'bg-background hover:bg-muted')}
    >
      {label}
      <span className={cn('tabular-nums text-xs', state === value ? 'text-background/70' : 'text-muted-foreground')}>{count.toLocaleString()}</span>
    </Link>
  )

  return (
    <>
      <PageHeader title="Messages" description="Every email ravn has sent, and what happened to it." />
      {campaign && (
        <p className="-mt-3 mb-4 text-sm text-muted-foreground">
          From the campaign <Link href={`/campaigns/${campaign.id}`} className="font-medium text-foreground hover:underline">{campaign.name}</Link>
        </p>
      )}
      <nav aria-label="Delivery state" className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {tab('All', undefined, total)}
        {visibleStates.map((s) => tab(s, s, countOf(s)))}
      </nav>
      <form action="/messages" className="relative mb-3 max-w-sm">
        <QueryFields fields={carry(q)} except={['to']} />
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input name="to" type="search" defaultValue={q.to ?? ''} placeholder="Recipient email" aria-label="Search by recipient" className="h-9 rounded-full pl-9" />
      </form>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <FilterSelect prefix="Period" value={period ?? (custom ? 'custom' : '')} options={periodOptions} />
        <FilterSelect prefix="Tag" value={q.tag ?? ''} options={tagOptions} disabled={tagNames.length === 0} />
        {filtered && <Link href={href({ state: q.state }, {})} className="px-1 text-sm text-muted-foreground hover:text-foreground hover:underline">Clear</Link>}
      </div>
      {page.items.length === 0 ? (
        <EmptyState icon={Mail} title={filtered || state ? 'No messages match these filters.' : 'No messages yet.'} description={filtered || state ? undefined : 'Messages show up here as soon as a campaign, automation or the API sends one.'} action={filtered || state ? <Link href="/messages" className={buttonVariants({ variant: 'outline' })}>Clear filters</Link> : <Link href="/campaigns/new" className={buttonVariants()}>Create a campaign</Link>} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow><TableHead>State</TableHead><TableHead>Recipient</TableHead><TableHead>Subject</TableHead><TableHead className="hidden lg:table-cell">Tags</TableHead><TableHead className="text-right">Created</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {page.items.map((m) => (
              <TableRow key={m.id} className="relative">
                <TableCell><StateBadge value={m.state} /></TableCell>
                <TableCell className="max-w-56 truncate">{m.to.join(', ')}</TableCell>
                <TableCell className="max-w-md truncate">
                  <Link href={`/messages/${m.id}`} className="font-medium after:absolute after:inset-0 hover:underline">{m.subject}</Link>
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  <div className="flex flex-wrap gap-1">{m.tags.slice(0, 3).map((t) => <Badge key={t} variant="secondary" className="font-normal">{t}</Badge>)}</div>
                </TableCell>
                <TableCell className="text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">{format(m.createdAt, 'MMM d, yyyy, h:mm a')}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {(q.cursor || page.nextCursor) && (
        <div className="mt-4 flex items-center gap-2 border-t pt-3">
          {q.cursor && <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={href(q, { cursor: '' })} />}>Back to newest</Button>}
          {page.nextCursor && <Button variant="outline" size="sm" className="ml-auto" nativeButton={false} render={<Link href={href(q, { cursor: page.nextCursor })} />}>Older messages</Button>}
        </div>
      )}
    </>
  )
}
