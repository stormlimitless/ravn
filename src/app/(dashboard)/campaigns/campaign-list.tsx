import Link from 'next/link'
import { format } from 'date-fns'
import { Folder, Mail, Megaphone } from 'lucide-react'
import type { Campaign } from '@prisma/client'
import { EmptyState } from '@/components/empty-state'
import { ListPagination } from '@/components/list-pagination'
import { StateBadge } from '@/components/state-badge'
import { buttonVariants } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { listCampaignPage } from '@/lib/campaigns/campaigns'
import { EMPTY_STATS, getCampaignStats, percent } from '@/lib/campaigns/stats'
import { SelectAllRows, SelectionProvider, SelectRow } from '@/components/selection'
import { CampaignActions, type RowActions } from './campaign-actions'
import { BulkMoveToolbar } from './campaign-selection'
import { archivedOf, campaignsHref, folderIdOf, queryRecord, stateOf, type CampaignQuery } from './query'

/** Keep in sync with loading.tsx. */
export const COLUMNS = 6

const stamp = (d: Date) => format(d, 'MMM d, yyyy, h:mm a')

/**
 * A draft that was never finished cannot be scheduled, so it gets Mailchimp's "Finish setup"
 * instead of "Edit" — the required fields are exactly the ones `CampaignInputSchema` demands.
 */
function needsSetup(c: Campaign): boolean {
  return c.state === 'draft' && !(c.name && c.subject && c.from && c.listId && (c.templateId || c.html))
}

function rowActions(c: Campaign): RowActions {
  return {
    id: c.id,
    name: c.name,
    label: needsSetup(c) ? 'Finish setup' : c.state === 'draft' ? 'Edit' : 'View report',
    href: `/campaigns/${c.id}`,
    canArchive: !c.archivedAt && (c.state === 'draft' || c.state === 'sent' || c.state === 'cancelled'),
    canUnarchive: c.archivedAt !== null,
    canDelete: c.state === 'draft' || c.state === 'cancelled',
  }
}

export async function CampaignList({
  orgId,
  query,
  folders,
  lists,
}: {
  orgId: string
  query: CampaignQuery
  folders: Array<{ id: string; name: string }>
  lists: Array<{ id: string; name: string }>
}) {
  const page = await listCampaignPage(orgId, {
    search: query.q || undefined,
    state: stateOf(query),
    archived: archivedOf(query),
    // Explicit undefined is "any folder" — folderIdOf keeps unfiled (null) distinct from it.
    folderId: folderIdOf(query.folder),
    sort: query.sort,
    page: query.page,
  })
  const stats = await getCampaignStats(orgId, page.items.map((c) => c.id))
  const listName = new Map(lists.map((l) => [l.id, l.name]))
  const folderName = new Map(folders.map((f) => [f.id, f.name]))

  if (page.items.length === 0) {
    return (
      <EmptyState
        icon={Megaphone}
        title={query.q ? `No campaigns match “${query.q}”.` : archivedOf(query) ? 'No archived campaigns.' : 'No campaigns match these filters.'}
        action={<Link href="/campaigns/new" className={buttonVariants({ variant: 'outline' })}>Create a campaign</Link>}
      />
    )
  }

  return (
    <>
      <SelectionProvider rows={page.items.map((c) => c.id)}>
        <BulkMoveToolbar folders={folders} />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8"><SelectAllRows label="campaign" /></TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Audience</TableHead>
              <TableHead>Analytics</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.items.map((c) => {
              const s = stats.get(c.id) ?? EMPTY_STATS
              return (
                <TableRow key={c.id}>
                  <TableCell><SelectRow id={c.id} label={c.name} /></TableCell>
                  <TableCell className="max-w-xs whitespace-normal">
                    <Link href={`/campaigns/${c.id}`} title={c.subject} className="font-semibold hover:underline">{c.name}</Link>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><Mail className="size-3.5" />Regular email</p>
                    <p className="text-xs text-muted-foreground">Last edited {stamp(c.updatedAt)}</p>
                  </TableCell>
                  <TableCell className="flex gap-1"><StateBadge value={c.state} />{c.archivedAt && <StateBadge value="archived" />}</TableCell>
                  <TableCell>
                    {listName.get(c.listId) ?? '—'}
                    {c.folderId && <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><Folder className="size-3.5" />{folderName.get(c.folderId) ?? 'Unknown folder'}</span>}
                  </TableCell>
                  <TableCell className="text-xs tabular-nums text-muted-foreground">
                    {c.state !== 'draft' && (
                      <>
                        <p className="text-foreground">{s.sent} sent · {s.delivered} delivered</p>
                        <p>Opened {percent(s.opened, s.sent)} · Clicked {percent(s.clicked, s.sent)} · Bounced {percent(s.bounced, s.sent)}</p>
                      </>
                    )}
                  </TableCell>
                  <TableCell className="text-right"><CampaignActions row={rowActions(c)} /></TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </SelectionProvider>
      <ListPagination page={page} hrefFor={(p) => campaignsHref(query, { page: p })} action="/campaigns" fields={queryRecord(query)} />
    </>
  )
}
