import Link from 'next/link'
import { Filter } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listSegments, MAX_SEGMENT_PAGE } from '@/lib/segments/segments'
import { memberCounts } from '@/lib/segments/membership'
import { formErrorMessage } from '@/lib/form-errors'
import { deleteSegmentAction } from './actions'

export default async function SegmentsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const { items, nextCursor } = await listSegments(org.id, { limit: MAX_SEGMENT_PAGE })
  const counts = await memberCounts(org.id, items.filter((s) => s.tracked).map((s) => s.id))
  return (
    <>
      <PageHeader title="Segments" description="A saved definition of which contacts. Narrow a campaign with one, or branch an automation on one." actions={<Link href="/segments/new" className={buttonVariants()}>New segment</Link>} />
      {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(q.error)}</AlertDescription></Alert>}
      {items.length === 0 ? (
        <EmptyState icon={Filter} title="No segments yet" description="Group contacts by what they do or who they are, like everyone who clicked in the last 30 days or customers on the pro plan. Segments update on their own." action={<Link href="/segments/new" className={buttonVariants()}>Create a segment</Link>} />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Slug</TableHead><TableHead>Members</TableHead><TableHead>Created</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {items.map((s) => (
              <TableRow key={s.id}>
                <TableCell><Link className="underline" href={`/segments/${s.slug}`}>{s.name}</Link></TableCell>
                <TableCell><code className="text-xs">{s.slug}</code></TableCell>
                {/* An em dash rather than a zero: an untracked segment is not counted, which is not the same as empty. */}
                <TableCell className="tabular-nums">{s.tracked ? counts.get(s.id) ?? 0 : '—'}</TableCell>
                <TableCell className="text-xs">{s.createdAt.toLocaleDateString()}</TableCell>
                <TableCell>
                  <form action={deleteSegmentAction}>
                    <input type="hidden" name="id" value={s.id} />
                    <Button type="submit" variant="ghost" size="sm" className="text-destructive">Delete</Button>
                  </form>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {nextCursor && <p className="mt-4 text-sm text-muted-foreground">Showing the {MAX_SEGMENT_PAGE} most recent segments. Older ones are reachable through the API.</p>}
    </>
  )
}
