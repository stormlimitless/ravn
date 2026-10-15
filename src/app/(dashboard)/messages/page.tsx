import Link from 'next/link'
import { Mail } from 'lucide-react'
import type { MessageState, Prisma } from '@prisma/client'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'
import { cursorPage } from '@/lib/api/pagination'

const STATES: MessageState[] = ['queued', 'sending', 'sent', 'delivered', 'bounced', 'complained', 'failed']
const PAGE = 50

function parseDayStart(value: string | undefined): Date | undefined {
  if (!value) return undefined
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) ? undefined : date
}

function parseDayEnd(value: string | undefined): Date | undefined {
  if (!value) return undefined
  const date = new Date(`${value}T23:59:59.999Z`)
  return Number.isNaN(date.getTime()) ? undefined : date
}

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ state?: string; to?: string; tag?: string; since?: string; until?: string; cursor?: string; campaign?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const since = parseDayStart(q.since)
  const until = parseDayEnd(q.until)
  const where: Prisma.MessageWhereInput = {
    organizationId: org.id,
    ...(q.state && STATES.includes(q.state as MessageState) ? { state: q.state as MessageState } : {}),
    ...(q.to ? { to: { has: q.to.toLowerCase() } } : {}),
    ...(q.tag ? { tags: { has: q.tag } } : {}),
    ...(since || until ? { createdAt: { ...(since ? { gte: since } : {}), ...(until ? { lte: until } : {}) } } : {}),
    ...(q.campaign ? { campaignId: q.campaign } : {}),
  }
  let cursorValid = true
  if (q.cursor) {
    const cursorMessage = await prisma.message.findFirst({ where: { id: q.cursor, organizationId: org.id }, select: { id: true } })
    cursorValid = !!cursorMessage
  }
  const rows = !cursorValid
    ? []
    : await prisma.message.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: PAGE + 1,
        ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
        select: { id: true, to: true, subject: true, state: true, tags: true, createdAt: true },
      })
  const page = cursorPage(rows, PAGE)
  const items = page.items
  const carry = { ...(q.state ? { state: q.state } : {}), ...(q.to ? { to: q.to } : {}), ...(q.tag ? { tag: q.tag } : {}), ...(q.since ? { since: q.since } : {}), ...(q.until ? { until: q.until } : {}), ...(q.campaign ? { campaign: q.campaign } : {}) }
  const nextHref = page.nextCursor ? `/messages?${new URLSearchParams({ ...carry, cursor: page.nextCursor })}` : null

  return (
    <>
      <PageHeader title="Messages" />
      <form className="flex flex-wrap gap-2 mb-4">
        {q.campaign && <input type="hidden" name="campaign" value={q.campaign} />}
        <Select name="state" defaultValue={q.state ?? ''}>
          <SelectTrigger><SelectValue placeholder="Any state" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="">Any state</SelectItem>
            {STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>
        <Input name="to" placeholder="Recipient" defaultValue={q.to ?? ''} className="w-56" />
        <Input name="tag" placeholder="Tag" defaultValue={q.tag ?? ''} className="w-40" />
        <Input name="since" type="date" aria-label="From date" defaultValue={q.since ?? ''} className="w-40" />
        <Input name="until" type="date" aria-label="To date" defaultValue={q.until ?? ''} className="w-40" />
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      {items.length === 0 ? (
        <EmptyState icon={Mail} title="No messages match." />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>State</TableHead><TableHead>To</TableHead><TableHead>Subject</TableHead><TableHead>Tags</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
          <TableBody>
            {items.map((m) => (
              <TableRow key={m.id}>
                <TableCell><StateBadge value={m.state} /></TableCell>
                <TableCell>{m.to.join(', ')}</TableCell>
                <TableCell><Link className="underline" href={`/messages/${m.id}`}>{m.subject}</Link></TableCell>
                <TableCell className="text-xs text-muted-foreground">{m.tags.join(', ')}</TableCell>
                <TableCell className="text-xs">{m.createdAt.toLocaleString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {nextHref && <div className="mt-4"><Link href={nextHref}><Button variant="outline">Next page</Button></Link></div>}
    </>
  )
}
