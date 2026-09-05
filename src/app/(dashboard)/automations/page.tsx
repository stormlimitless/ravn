import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { EMPTY_RUN_COUNTS, getRunCounts, listAutomations } from '@/lib/automations/automations'
import { parseSteps, triggerOf } from '@/lib/automations/schemas'
import { listLists } from '@/lib/contacts/lists'

export default async function AutomationsPage({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const [page, lists] = await Promise.all([listAutomations(org.id, { cursor: q.cursor, limit: 50 }), listLists(org.id)])
  const counts = await getRunCounts(org.id, page.items.map((a) => a.id))
  const listName = new Map(lists.map((l) => [l.id, l.name]))
  const describe = (a: (typeof page.items)[number]) => {
    const t = triggerOf(a)
    return t.type === 'event' ? `Event ${t.name}` : `Subscribed to ${listName.get(t.listId) ?? 'a list'}`
  }
  return (
    <>
      <PageHeader title="Automations" description="Timed sequences that start when an event is recorded or a contact joins a list." actions={<Link href="/automations/new"><Button>New automation</Button></Link>} />
      {page.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No automations yet.</p>
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>State</TableHead><TableHead>Trigger</TableHead><TableHead>Steps</TableHead><TableHead>Running</TableHead><TableHead>Completed</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
          <TableBody>
            {page.items.map((a) => {
              const c = counts.get(a.id) ?? EMPTY_RUN_COUNTS
              return (
                <TableRow key={a.id}>
                  <TableCell><Link className="underline" href={`/automations/${a.id}`}>{a.name}</Link></TableCell>
                  <TableCell><StateBadge value={a.state} /></TableCell>
                  <TableCell className="text-xs">{describe(a)}</TableCell>
                  <TableCell className="tabular-nums">{parseSteps(a.steps).length}</TableCell>
                  <TableCell className="tabular-nums">{c.running}</TableCell>
                  <TableCell className="tabular-nums">{c.completed}</TableCell>
                  <TableCell className="text-xs">{a.createdAt.toLocaleDateString()}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      {page.nextCursor && <div className="mt-4"><Link href={`/automations?cursor=${page.nextCursor}`}><Button variant="outline">Next page</Button></Link></div>}
    </>
  )
}
