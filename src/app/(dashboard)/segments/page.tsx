import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listSegments, MAX_SEGMENT_PAGE } from '@/lib/segments/segments'
import { formErrorMessage } from '@/lib/form-errors'
import { deleteSegmentAction } from './actions'

export default async function SegmentsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const { items, nextCursor } = await listSegments(org.id, { limit: MAX_SEGMENT_PAGE })
  return (
    <>
      <PageHeader title="Segments" description="A saved definition of which contacts. Narrow a campaign with one, or branch an automation on one." actions={<Link href="/segments/new"><Button>New segment</Button></Link>} />
      {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(q.error)}</AlertDescription></Alert>}
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No segments yet.</p>
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Slug</TableHead><TableHead>Created</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {items.map((s) => (
              <TableRow key={s.id}>
                <TableCell><Link className="underline" href={`/segments/${s.slug}`}>{s.name}</Link></TableCell>
                <TableCell><code className="text-xs">{s.slug}</code></TableCell>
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
