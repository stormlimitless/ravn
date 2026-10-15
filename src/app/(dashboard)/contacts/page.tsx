import Link from 'next/link'
import { Users } from 'lucide-react'
import type { ContactStatus } from '@prisma/client'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listContacts } from '@/lib/contacts/contacts'
import { listLists } from '@/lib/contacts/lists'
import { formErrorMessage } from '@/lib/form-errors'
import { createContactAction } from './actions'

const STATUSES: ContactStatus[] = ['active', 'unsubscribed', 'bounced', 'complained']
type Query = { search?: string; tag?: string; list?: string; status?: string; cursor?: string; error?: string }

export default async function ContactsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const status = STATUSES.includes(q.status as ContactStatus) ? (q.status as ContactStatus) : undefined
  const [page, lists] = await Promise.all([
    listContacts(org.id, { search: q.search, tag: q.tag, list: q.list, status, cursor: q.cursor, limit: 50 }),
    listLists(org.id),
  ])
  const carry = Object.fromEntries(Object.entries({ search: q.search, tag: q.tag, list: q.list, status: q.status }).filter(([, v]) => v)) as Record<string, string>
  const nextHref = page.nextCursor ? `/contacts?${new URLSearchParams({ ...carry, cursor: page.nextCursor })}` : null
  // eslint-disable-next-line @next/next/no-html-link-for-pages -- false positive: the [id] dynamic segment's wildcard regex incidentally matches this literal sibling route; a real <a> is needed for the CSV download anyway
  const exportLink = <a href="/contacts/export"><Button variant="outline">Export CSV</Button></a>

  return (
    <>
      <PageHeader
        title="Contacts"
        description="People you can send campaigns to. Bounced and complained contacts are excluded automatically."
        actions={<div className="flex gap-2">{exportLink}<Link href="/contacts/import"><Button>Import CSV</Button></Link></div>}
      />
      {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(q.error)}</AlertDescription></Alert>}
      <div className="flex flex-wrap gap-6 mb-4">
        <form className="flex flex-wrap gap-2">
          <Input name="search" placeholder="Email starts with" defaultValue={q.search ?? ''} className="w-56" aria-label="Search" />
          <Input name="tag" placeholder="Tag" defaultValue={q.tag ?? ''} className="w-40" aria-label="Tag" />
          <Select name="list" defaultValue={q.list ?? ''}>
            <SelectTrigger aria-label="List"><SelectValue placeholder="Any list" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">Any list</SelectItem>
              {lists.map((l) => <SelectItem key={l.id} value={l.slug}>{l.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select name="status" defaultValue={q.status ?? ''}>
            <SelectTrigger aria-label="Status"><SelectValue placeholder="Any status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">Any status</SelectItem>
              {STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button type="submit" variant="outline">Filter</Button>
        </form>
        <form action={createContactAction} className="flex gap-2">
          <Input name="email" type="email" placeholder="Add contact by email" required className="w-64" aria-label="New contact email" />
          <Button type="submit" variant="outline">Add</Button>
        </form>
      </div>
      {page.items.length === 0 ? (
        <EmptyState icon={Users} title="No contacts match." />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Email</TableHead><TableHead>Name</TableHead><TableHead>Status</TableHead><TableHead>Tags</TableHead><TableHead>Source</TableHead><TableHead>Added</TableHead></TableRow></TableHeader>
          <TableBody>
            {page.items.map((c) => (
              <TableRow key={c.id}>
                <TableCell><Link className="underline" href={`/contacts/${c.id}`}>{c.email}</Link></TableCell>
                <TableCell>{[c.firstName, c.lastName].filter(Boolean).join(' ')}</TableCell>
                <TableCell><StateBadge value={c.status} /></TableCell>
                <TableCell className="text-xs text-muted-foreground">{c.tags.join(', ')}</TableCell>
                <TableCell className="text-xs">{c.source}</TableCell>
                <TableCell className="text-xs">{c.createdAt.toLocaleDateString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {nextHref && <div className="mt-4"><Link href={nextHref}><Button variant="outline">Next page</Button></Link></div>}
    </>
  )
}
