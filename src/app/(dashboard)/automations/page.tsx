import Link from 'next/link'
import { Workflow } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { buttonVariants } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { EMPTY_RUN_COUNTS, getRunCounts, listAutomations } from '@/lib/automations/automations'
import { parseSteps, triggerOf } from '@/lib/automations/schemas'
import { listLists } from '@/lib/contacts/lists'
import { listSegments } from '@/lib/segments/segments'
import { RecipePicker } from './recipe-picker'
import { triggerSummary } from './trigger-text'

export default async function AutomationsPage({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const [page, lists, segments] = await Promise.all([
    listAutomations(org.id, { cursor: q.cursor, limit: 50 }),
    listLists(org.id),
    listSegments(org.id, { limit: 100 }),
  ])
  const counts = await getRunCounts(org.id, page.items.map((a) => a.id))
  const names = { lists: new Map(lists.map((l) => [l.id, l.name])), segments: new Map(segments.items.map((s) => [s.id, s.name])) }
  const describe = (a: (typeof page.items)[number]) => triggerSummary(triggerOf(a), names)
  return (
    <>
      <PageHeader title="Automations" description="Timed sequences that start when an event is recorded or a contact joins a list." actions={<Link href="/automations/new" className={buttonVariants()}>New automation</Link>} />
      {page.items.length === 0 ? (
        <div className="space-y-4">
          <EmptyState icon={Workflow} title="No automations yet" description="Automations send on their own: a welcome series when someone joins a list, a follow-up after a purchase, a nudge when a contact goes quiet. Start from a recipe and change anything before you turn it on." />
          <RecipePicker />
        </div>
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
      {page.nextCursor && <div className="mt-4"><Link href={`/automations?cursor=${page.nextCursor}`} className={buttonVariants({ variant: 'outline' })}>Next page</Link></div>}
    </>
  )
}
