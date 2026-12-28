import Link from 'next/link'
import { List as ListIcon } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listLists } from '@/lib/contacts/lists'
import { formErrorMessage } from '@/lib/form-errors'
import { createListAction } from './actions'

export default async function ListsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const lists = await listLists(org.id)
  return (
    <>
      <PageHeader title="Lists" description="Campaigns are sent to one list. Contacts can unsubscribe from a list without leaving the others." />
      {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(q.error)}</AlertDescription></Alert>}
      <form action={createListAction} className="flex flex-wrap gap-2 mb-6">
        <Input name="name" placeholder="List name" required className="w-56" aria-label="List name" />
        <Input name="description" placeholder="Description (optional)" className="w-80" aria-label="Description" />
        <Button type="submit">Create list</Button>
      </form>
      {lists.length === 0 ? (
        <EmptyState icon={ListIcon} title="No lists yet" description="A list is who a campaign goes to, like a newsletter or product updates. Name your first one above, then import contacts or connect a signup form." />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Slug</TableHead><TableHead>Subscribed</TableHead><TableHead>Unsubscribed</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
          <TableBody>
            {lists.map((l) => (
              <TableRow key={l.id}>
                <TableCell><Link className="underline" href={`/lists/${l.slug}`}>{l.name}</Link>{l.description && <div className="text-xs text-muted-foreground">{l.description}</div>}</TableCell>
                <TableCell><code className="text-xs">{l.slug}</code></TableCell>
                <TableCell className="tabular-nums">{l.subscribed}</TableCell>
                <TableCell className="tabular-nums">{l.unsubscribed}</TableCell>
                <TableCell className="text-xs">{l.createdAt.toLocaleDateString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  )
}
