import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Users } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { getList, listMembers } from '@/lib/contacts/lists'
import { prisma } from '@/lib/db/prisma'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { formErrorMessage } from '@/lib/form-errors'
import { removeMemberAction, setDoubleOptInAction } from '../actions'

function Stat({ label, value }: { label: string; value: number }) {
  return <Card><CardHeader className="pb-2"><CardDescription>{label}</CardDescription><CardTitle className="text-2xl tabular-nums sm:text-3xl">{value}</CardTitle></CardHeader></Card>
}

export default async function ListPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ cursor?: string; error?: string }> }) {
  const { slug } = await params
  const q = await searchParams
  const { org } = await requireOrg()
  const list = await getList(org.id, slug)
  if (!list) notFound()
  const [page, subscribed, unsubscribed, pending] = await Promise.all([
    listMembers(org.id, list.id, { cursor: q.cursor, limit: 50 }),
    prisma.listMembership.count({ where: { organizationId: org.id, listId: list.id, status: 'subscribed' } }),
    prisma.listMembership.count({ where: { organizationId: org.id, listId: list.id, status: 'unsubscribed' } }),
    prisma.listMembership.count({ where: { organizationId: org.id, listId: list.id, status: 'pending' } }),
  ])
  const error = formErrorMessage(q.error)
  return (
    <>
      <PageHeader title={list.name} description={list.description ?? `Slug ${list.slug}`} actions={<Link href={`/contacts?list=${list.slug}`} className={buttonVariants({ variant: 'outline' })}>Filter contacts</Link>} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <Stat label="Subscribed" value={subscribed} />
        <Stat label="Unsubscribed" value={unsubscribed} />
        {(list.doubleOptIn || pending > 0) && <Stat label="Awaiting confirmation" value={pending} />}
      </div>
      {error && <Alert variant="destructive" className="mb-4"><AlertTitle>Could not save</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      <Card className="mb-6">
        <CardContent>
          <form action={setDoubleOptInAction} className="flex flex-wrap items-start justify-between gap-4">
            <input type="hidden" name="slug" value={list.slug} />
            <div className="flex items-start gap-2">
              <Checkbox id="doubleOptIn" name="doubleOptIn" defaultChecked={list.doubleOptIn} className="mt-0.5" />
              <div>
                <Label htmlFor="doubleOptIn">Double opt-in for form signups</Label>
                <p className="text-sm text-muted-foreground">People who sign up through a form get a confirmation email and only join the list once they confirm. It keeps mistyped and fake addresses off the list. Imports and the API subscribe directly.</p>
              </div>
            </div>
            <Button type="submit" variant="outline" size="sm">Save</Button>
          </form>
        </CardContent>
      </Card>
      {page.items.length === 0 ? (
        <EmptyState icon={Users} title="No members yet. Import a CSV or add contacts to this list from their detail page." />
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
      {page.nextCursor && <div className="mt-4"><Link href={`/lists/${list.slug}?cursor=${page.nextCursor}`} className={buttonVariants({ variant: 'outline' })}>Next page</Link></div>}
    </>
  )
}
