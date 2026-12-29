import Link from 'next/link'
import { Ban } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listSuppressions } from '@/lib/email/suppression'
import { formErrorMessage } from '@/lib/form-errors'
import { addSuppressionAction, removeSuppressionAction } from './actions'

export default async function SuppressionsPage({ searchParams }: { searchParams: Promise<{ search?: string; cursor?: string; error?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const page = await listSuppressions(org.id, { search: q.search, cursor: q.cursor, limit: 50 })
  return (
    <>
      <PageHeader title="Suppressions" description="Addresses ravn will refuse to send to. Hard bounces and complaints are added automatically." actions={<a href="/suppressions/export"><Button variant="outline">Export CSV</Button></a>} />
      {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(q.error)}</AlertDescription></Alert>}
      <div className="flex flex-wrap gap-6 mb-4">
        <form className="flex gap-2"><Input name="search" placeholder="Search email" defaultValue={q.search ?? ''} className="w-64" /><Button type="submit" variant="outline">Search</Button></form>
        <form action={addSuppressionAction} className="flex gap-2"><Input name="email" type="email" placeholder="Add address" required className="w-64" /><Button type="submit">Suppress</Button></form>
      </div>
      {page.items.length === 0 ? (
        <EmptyState icon={Ban} title="No suppressed addresses" description="Hard bounces and spam complaints land here automatically, and ravn never sends to them again. You can also add an address by hand." />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Email</TableHead><TableHead>Reason</TableHead><TableHead>Source</TableHead><TableHead>Added</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {page.items.map((s) => (
              <TableRow key={s.id}>
                <TableCell>{s.email}</TableCell>
                <TableCell>{s.reason}</TableCell>
                <TableCell>{s.sourceMessageId ? <Link className="underline text-xs" href={`/messages/${s.sourceMessageId}`}>message</Link> : '—'}</TableCell>
                <TableCell className="text-xs">{s.createdAt.toLocaleString()}</TableCell>
                <TableCell className="text-right"><form action={removeSuppressionAction}><input type="hidden" name="email" value={s.email} /><Button size="sm" variant="ghost" type="submit">Remove</Button></form></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {page.nextCursor && <div className="mt-4"><Link href={`/suppressions?${new URLSearchParams({ ...(q.search ? { search: q.search } : {}), cursor: page.nextCursor })}`} className={buttonVariants({ variant: 'outline' })}>Next page</Link></div>}
    </>
  )
}
