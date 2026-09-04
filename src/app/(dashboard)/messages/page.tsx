import Link from 'next/link'
import type { MessageState, Prisma } from '@prisma/client'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'
import { cursorPage } from '@/lib/api/pagination'

const STATES: MessageState[] = ['queued', 'sending', 'sent', 'delivered', 'bounced', 'complained', 'failed']
const PAGE = 50

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ state?: string; to?: string; tag?: string; cursor?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const where: Prisma.MessageWhereInput = {
    organizationId: org.id,
    ...(q.state && STATES.includes(q.state as MessageState) ? { state: q.state as MessageState } : {}),
    ...(q.to ? { to: { has: q.to.toLowerCase() } } : {}),
    ...(q.tag ? { tags: { has: q.tag } } : {}),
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
  const nextHref = page.nextCursor ? `/messages?${new URLSearchParams({ ...(q.state ? { state: q.state } : {}), ...(q.to ? { to: q.to } : {}), ...(q.tag ? { tag: q.tag } : {}), cursor: page.nextCursor })}` : null

  return (
    <>
      <PageHeader title="Messages" />
      <form className="flex flex-wrap gap-2 mb-4">
        <select name="state" defaultValue={q.state ?? ''} className="h-9 rounded-md border bg-background px-2 text-sm">
          <option value="">Any state</option>
          {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <Input name="to" placeholder="Recipient" defaultValue={q.to ?? ''} className="w-56" />
        <Input name="tag" placeholder="Tag" defaultValue={q.tag ?? ''} className="w-40" />
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No messages match.</p>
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
