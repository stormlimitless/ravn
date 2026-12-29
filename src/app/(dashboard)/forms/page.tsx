import Link from 'next/link'
import { ClipboardList } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { buttonVariants } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listForms, submissionCount } from '@/lib/forms/forms'
import { listLists } from '@/lib/contacts/lists'

export default async function FormsPage() {
  const { org } = await requireOrg()
  const [page, lists] = await Promise.all([listForms(org.id, { limit: 50 }), listLists(org.id)])
  const counts = await submissionCount(org.id, page.items.map((f) => f.id))
  const listName = new Map(lists.map((l) => [l.id, l.name]))

  return (
    <>
      <PageHeader title="Forms" description="Capture new contacts with a hosted page, an embedded iframe, or a popup." actions={<Link href="/forms/new" className={buttonVariants()}>New form</Link>} />
      {page.items.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No signup forms yet" description="Grow your list with a hosted signup page, an embed for your site or a popup. New signups join the list you choose." action={<Link href="/forms/new" className={buttonVariants()}>Create a form</Link>} />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Status</TableHead><TableHead>List</TableHead><TableHead>Submissions</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
          <TableBody>
            {page.items.map((f) => (
              <TableRow key={f.id}>
                <TableCell><Link className="underline" href={`/forms/${f.slug}`}>{f.name}</Link><div className="text-xs text-muted-foreground">{f.slug}</div></TableCell>
                <TableCell><StateBadge value={f.status} /></TableCell>
                <TableCell>{f.listId ? listName.get(f.listId) ?? '—' : '—'}</TableCell>
                <TableCell className="tabular-nums">{counts.get(f.id) ?? 0}</TableCell>
                <TableCell className="text-xs">{f.createdAt.toLocaleDateString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  )
}
