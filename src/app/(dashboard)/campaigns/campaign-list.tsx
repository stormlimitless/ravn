import Link from 'next/link'
import { format } from 'date-fns'
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Folder, Mail, Megaphone, type LucideIcon } from 'lucide-react'
import type { Campaign } from '@prisma/client'
import { EmptyState } from '@/components/empty-state'
import { StateBadge } from '@/components/state-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { listCampaignPage, type CampaignListPage } from '@/lib/campaigns/campaigns'
import { EMPTY_STATS, getCampaignStats, percent } from '@/lib/campaigns/stats'
import { CampaignActions, type RowActions } from './campaign-actions'
import { BulkMoveToolbar, CampaignSelection, SelectAllCampaigns, SelectCampaign } from './campaign-selection'
import { archivedOf, campaignsHref, folderIdOf, stateOf, type CampaignQuery } from './query'
import { QueryFields } from './query-fields'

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

function PageLink({ href, label, icon: Icon, disabled }: { href: string; label: string; icon: LucideIcon; disabled: boolean }) {
  if (disabled) return <Button size="icon-sm" variant="ghost" disabled aria-label={label}><Icon /></Button>
  return (
    <Link href={href} aria-label={label} className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
      <Icon className="size-4" />
    </Link>
  )
}

function Footer({ query, page }: { query: CampaignQuery; page: CampaignListPage }) {
  const from = page.total === 0 ? 0 : (page.page - 1) * page.perPage + 1
  const to = Math.min(page.total, page.page * page.perPage)
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-3 text-xs text-muted-foreground">
      <span className="tabular-nums">Showing results {from} - {to} of {page.total}</span>
      <div className="ml-auto flex items-center gap-1">
        <PageLink href={campaignsHref(query, { page: 1 })} label="First page" icon={ChevronsLeft} disabled={page.page <= 1} />
        <PageLink href={campaignsHref(query, { page: page.page - 1 })} label="Previous page" icon={ChevronLeft} disabled={page.page <= 1} />
        <form action="/campaigns" className="flex items-center gap-1.5">
          <QueryFields query={query} />
          <span>Page</span>
          <Input name="page" defaultValue={String(page.page)} aria-label="Page number" className="h-7 w-12 px-1 text-center text-xs tabular-nums" />
          <span>of <span className="tabular-nums">{page.pages}</span></span>
        </form>
        <PageLink href={campaignsHref(query, { page: page.page + 1 })} label="Next page" icon={ChevronRight} disabled={page.page >= page.pages} />
        <PageLink href={campaignsHref(query, { page: page.pages })} label="Last page" icon={ChevronsRight} disabled={page.page >= page.pages} />
      </div>
    </div>
  )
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
        action={<Link href="/campaigns/new"><Button variant="outline">Create a campaign</Button></Link>}
      />
    )
  }

  return (
    <>
      <CampaignSelection>
        <BulkMoveToolbar folders={folders} />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8"><SelectAllCampaigns ids={page.items.map((c) => c.id)} /></TableHead>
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
                  <TableCell><SelectCampaign id={c.id} label={c.name} /></TableCell>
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
      </CampaignSelection>
      <Footer query={query} page={page} />
    </>
  )
}
