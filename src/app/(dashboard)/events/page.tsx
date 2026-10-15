import Link from 'next/link'
import { Activity } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listEvents } from '@/lib/events/events'

function preview(properties: unknown): string {
  const text = JSON.stringify(properties)
  return text.length > 80 ? `${text.slice(0, 77)}...` : text
}

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ name?: string; email?: string; cursor?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const page = await listEvents(org.id, { name: q.name || undefined, email: q.email || undefined, cursor: q.cursor, limit: 50 })
  const carry = { ...(q.name ? { name: q.name } : {}), ...(q.email ? { email: q.email } : {}) }
  const nextHref = page.nextCursor ? `/events?${new URLSearchParams({ ...carry, cursor: page.nextCursor })}` : null
  return (
    <>
      <PageHeader title="Events" description="What your application told ravn about each contact. Record them with POST /api/v1/events." />
      <form className="flex flex-wrap gap-2 mb-4">
        <Input name="name" placeholder="Event name" defaultValue={q.name ?? ''} className="w-56" aria-label="Event name" />
        <Input name="email" placeholder="Contact email" defaultValue={q.email ?? ''} className="w-64" aria-label="Contact email" />
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      {page.items.length === 0 ? (
        <EmptyState icon={Activity} title="No events match." />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Contact</TableHead><TableHead>Occurred</TableHead><TableHead>Properties</TableHead></TableRow></TableHeader>
          <TableBody>
            {page.items.map((e) => (
              <TableRow key={e.id}>
                <TableCell><code className="text-xs">{e.name}</code></TableCell>
                <TableCell><Link className="underline" href={`/contacts/${e.contactId}`}>{e.contact.email}</Link></TableCell>
                <TableCell className="text-xs">{e.occurredAt.toLocaleString()}</TableCell>
                <TableCell className="text-xs font-mono text-muted-foreground">{preview(e.properties)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {nextHref && <div className="mt-4"><Link href={nextHref}><Button variant="outline">Next page</Button></Link></div>}
    </>
  )
}
