import Link from 'next/link'
import { Plug } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listEndpoints } from '@/lib/webhooks/endpoints'
import { WebhookForm } from './webhook-form'

export default async function WebhooksPage() {
  const { org, role } = await requireOrg()
  const page = await listEndpoints(org.id, { limit: 50 })
  const canManage = role !== 'member'
  return (
    <>
      <PageHeader title="Webhooks" description="Deliver event payloads to your own HTTP endpoints, signed with a per-endpoint secret." />
      {canManage && (
        <div className="mb-8 max-w-xl space-y-2">
          <h2 className="text-sm font-medium">New endpoint</h2>
          <WebhookForm mode="create" initial={{ id: '', url: '', description: '', events: [] }} />
        </div>
      )}
      {page.items.length === 0 ? (
        <EmptyState icon={Plug} title="No webhook endpoints yet" description="Add an endpoint and ravn calls your application when a message is delivered, bounces or is opened, when a campaign finishes, and when an automation run ends." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>URL</TableHead>
              <TableHead>Subscribed</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Failures</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.items.map((endpoint) => (
              <TableRow key={endpoint.id}>
                <TableCell><Link className="underline" href={`/webhooks/${endpoint.id}`}>{endpoint.url}</Link></TableCell>
                <TableCell className="tabular-nums">{endpoint.events.length}</TableCell>
                <TableCell><StateBadge value={endpoint.state} /></TableCell>
                <TableCell className="tabular-nums">{endpoint.failureCount}</TableCell>
                <TableCell className="text-xs">{endpoint.createdAt.toLocaleDateString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  )
}
