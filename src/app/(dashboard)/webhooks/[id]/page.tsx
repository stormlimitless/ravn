import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Plug } from 'lucide-react'
import type { WebhookDeliveryState } from '@prisma/client'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cursorPage } from '@/lib/api/pagination'
import { requireOrg } from '@/lib/auth/current-user'
import { prisma } from '@/lib/db/prisma'
import { getEndpoint } from '@/lib/webhooks/endpoints'
import { deleteWebhookAction, redeliverAction, setWebhookStateAction } from '../actions'
import { WebhookForm } from '../webhook-form'

const STATES: WebhookDeliveryState[] = ['pending', 'delivered', 'failed']

export default async function WebhookEndpointPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ state?: string; cursor?: string; error?: string }>
}) {
  const { id } = await params
  const q = await searchParams
  const { org, role } = await requireOrg()
  const endpoint = await getEndpoint(org.id, id)
  if (!endpoint) notFound()
  const canManage = role !== 'member'

  const filter = STATES.includes(q.state as WebhookDeliveryState) ? (q.state as WebhookDeliveryState) : undefined
  const limit = 50
  // Prisma resolves a cursor by a bare id lookup that ignores the where clause, so an id from another
  // endpoint would silently anchor this page's window and an unknown one would throw. Check it first.
  const cursor = q.cursor
    ? (await prisma.webhookDelivery.findFirst({ where: { id: q.cursor, organizationId: org.id, endpointId: endpoint.id }, select: { id: true } }))?.id
    : undefined
  const rows = await prisma.webhookDelivery.findMany({
    where: { organizationId: org.id, endpointId: endpoint.id, ...(filter ? { state: filter } : {}) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    select: { id: true, eventType: true, state: true, attempts: true, responseStatus: true, error: true, createdAt: true },
  })
  const page = cursorPage(rows, limit)
  const carry: Record<string, string> = filter ? { state: filter } : {}
  const nextHref = page.nextCursor ? `/webhooks/${endpoint.id}?${new URLSearchParams({ ...carry, cursor: page.nextCursor })}` : null

  const actions = (
    <div className="flex items-center gap-2">
      <StateBadge value={endpoint.state} />
      {canManage && (
        <>
          <form action={setWebhookStateAction}>
            <input type="hidden" name="id" value={endpoint.id} />
            <input type="hidden" name="state" value={endpoint.state === 'disabled' ? 'active' : 'disabled'} />
            <Button type="submit" size="sm" variant="outline">{endpoint.state === 'disabled' ? 'Enable' : 'Disable'}</Button>
          </form>
          <form action={deleteWebhookAction}>
            <input type="hidden" name="id" value={endpoint.id} />
            <Button type="submit" size="sm" variant="ghost" className="text-destructive">Delete</Button>
          </form>
        </>
      )}
    </div>
  )
  const errorAlert = q.error && (
    <Alert variant="destructive" className="mb-4">
      <AlertTitle>Could not apply</AlertTitle>
      <AlertDescription>{q.error}</AlertDescription>
    </Alert>
  )

  return (
    <>
      <PageHeader title={endpoint.url} description={endpoint.description ?? undefined} actions={actions} />
      {errorAlert}
      {canManage && (
        <div className="mb-8 max-w-xl">
          <WebhookForm
            mode="edit"
            initial={{ id: endpoint.id, url: endpoint.url, description: endpoint.description ?? '', events: endpoint.events, state: endpoint.state }}
          />
        </div>
      )}

      <h2 className="text-sm font-medium mb-2">Deliveries</h2>
      <form className="flex gap-2 mb-4">
        <Select name="state" defaultValue={filter ?? ''}>
          <SelectTrigger aria-label="Delivery state"><SelectValue placeholder="Any state" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="">Any state</SelectItem>
            {STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      {page.items.length === 0 ? (
        <EmptyState icon={Plug} title="No deliveries yet." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Event</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Attempts</TableHead>
              <TableHead>Response</TableHead>
              <TableHead>Error</TableHead>
              <TableHead>Created</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.items.map((delivery) => (
              <TableRow key={delivery.id}>
                <TableCell className="text-xs">{delivery.eventType}</TableCell>
                <TableCell><StateBadge value={delivery.state} /></TableCell>
                <TableCell className="tabular-nums">{delivery.attempts}</TableCell>
                <TableCell className="tabular-nums">{delivery.responseStatus ?? '—'}</TableCell>
                <TableCell className="max-w-xs truncate text-xs text-muted-foreground">{delivery.error ?? ''}</TableCell>
                <TableCell className="text-xs">{delivery.createdAt.toLocaleString()}</TableCell>
                <TableCell>
                  {/* A pending row still has a live job of its own; redelivering it would put a second copy in flight. */}
                  {canManage && delivery.state !== 'pending' && (
                    <form action={redeliverAction}>
                      <input type="hidden" name="deliveryId" value={delivery.id} />
                      <input type="hidden" name="endpointId" value={endpoint.id} />
                      <Button type="submit" size="sm" variant="outline">Redeliver</Button>
                    </form>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {nextHref && (
        <div className="mt-4">
          <Link href={nextHref} className={buttonVariants({ variant: 'outline' })}>Next page</Link>
        </div>
      )}
    </>
  )
}
