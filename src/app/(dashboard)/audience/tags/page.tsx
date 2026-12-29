import Link from 'next/link'
import { Tag } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listTags } from '@/lib/contacts/tags'
import { formErrorMessage } from '@/lib/form-errors'
import { deleteTagAction, renameTagAction } from './actions'

export default async function TagsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const tags = await listTags(org.id)
  const total = tags.reduce((n, t) => n + t.count, 0)

  return (
    <>
      <PageHeader
        title="Tags"
        description="Free-form labels stored on the contact itself. A tag exists while at least one contact carries it, so there is nothing to create here — tag a contact instead."
        actions={<Link href="/contacts" className={buttonVariants({ variant: 'outline' })}>All contacts</Link>}
      />
      {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(q.error)}</AlertDescription></Alert>}
      {tags.length === 0 ? (
        <EmptyState icon={Tag} title="No tags yet. Open a contact and add one." action={<Link href="/contacts" className={buttonVariants()}>Go to contacts</Link>} />
      ) : (
        <>
          <Table>
            <TableHeader><TableRow><TableHead>Tag</TableHead><TableHead>Contacts</TableHead><TableHead>Rename</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {tags.map((t) => (
                <TableRow key={t.name}>
                  <TableCell><Link className="underline" href={`/contacts?tag=${encodeURIComponent(t.name)}`}>{t.name}</Link></TableCell>
                  <TableCell className="tabular-nums">{t.count}</TableCell>
                  <TableCell>
                    <form action={renameTagAction} className="flex gap-2">
                      <input type="hidden" name="from" value={t.name} />
                      <Input name="to" defaultValue={t.name} maxLength={64} required className="h-8 w-48" aria-label={`New name for ${t.name}`} />
                      <Button type="submit" variant="outline" size="sm">Rename</Button>
                    </form>
                  </TableCell>
                  <TableCell>
                    <form action={deleteTagAction}>
                      <input type="hidden" name="name" value={t.name} />
                      <Button type="submit" variant="ghost" size="sm" className="text-destructive">Delete</Button>
                    </form>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-4 text-sm text-muted-foreground">{tags.length} tags across {total} taggings. Deleting a tag removes it from every contact; the contacts stay.</p>
        </>
      )}
    </>
  )
}
