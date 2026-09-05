import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { getList, listMembers } from '@/lib/contacts/lists'
import { removeMemberAction } from '../actions'

export default async function ListPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ cursor?: string }> }) {
  const { slug } = await params
  const q = await searchParams
  const { org } = await requireOrg()
  const list = await getList(org.id, slug)
  if (!list) notFound()
  const page = await listMembers(org.id, list.id, { cursor: q.cursor, limit: 50 })
  return (
    <>
      <PageHeader title={list.name} description={list.description ?? `Slug ${list.slug}`} actions={<Link href={`/contacts?list=${list.slug}`}><Button variant="outline">Filter contacts</Button></Link>} />
      {page.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No members yet. Import a CSV or add contacts to this list from their detail page.</p>
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Email</TableHead><TableHead>Name</TableHead><TableHead>Membership</TableHead><TableHead>Contact</TableHead><TableHead>Since</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {page.items.map((m) => (
              <TableRow key={m.id}>
                <TableCell><Link className="underline" href={`/contacts/${m.contact.id}`}>{m.contact.email}</Link></TableCell>
                <TableCell>{[m.contact.firstName, m.contact.lastName].filter(Boolean).join(' ')}</TableCell>
                <TableCell><StateBadge value={m.status} /></TableCell>
                <TableCell><StateBadge value={m.contact.status} /></TableCell>
                <TableCell className="text-xs">{m.subscribedAt.toLocaleDateString()}</TableCell>
                <TableCell className="text-right">
                  {m.status === 'subscribed' && (
                    <form action={removeMemberAction}>
                      <input type="hidden" name="slug" value={list.slug} />
                      <input type="hidden" name="contactId" value={m.contactId} />
                      <Button size="sm" variant="ghost" type="submit">Remove</Button>
                    </form>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {page.nextCursor && <div className="mt-4"><Link href={`/lists/${list.slug}?cursor=${page.nextCursor}`}><Button variant="outline">Next page</Button></Link></div>}
    </>
  )
}
