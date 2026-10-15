import Link from 'next/link'
import { Megaphone } from 'lucide-react'
import type { CampaignState } from '@prisma/client'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listCampaigns } from '@/lib/campaigns/campaigns'
import { EMPTY_STATS, getCampaignStats, percent } from '@/lib/campaigns/stats'
import { listLists } from '@/lib/contacts/lists'
import { archiveCampaignAction, unarchiveCampaignAction } from './actions'

const STATES: CampaignState[] = ['draft', 'scheduled', 'sending', 'sent', 'cancelled']

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ cursor?: string; state?: string; archived?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const state = q.state && STATES.includes(q.state as CampaignState) ? (q.state as CampaignState) : undefined
  const archived = q.archived === '1'
  const [page, lists] = await Promise.all([listCampaigns(org.id, { cursor: q.cursor, limit: 50, state, archived }), listLists(org.id)])
  const stats = await getCampaignStats(org.id, page.items.map((c) => c.id))
  const listName = new Map(lists.map((l) => [l.id, l.name]))
  const carry = { ...(state ? { state } : {}), ...(archived ? { archived: '1' } : {}) }
  const nextHref = page.nextCursor ? `/campaigns?${new URLSearchParams({ ...carry, cursor: page.nextCursor })}` : null

  return (
    <>
      <PageHeader title="Campaigns" description="One email to everyone on a list, paced to your SES send rate." actions={<Link href="/campaigns/new"><Button>New campaign</Button></Link>} />
      <form className="flex flex-wrap items-center gap-2 mb-4">
        <Select name="state" defaultValue={state ?? ''}>
          <SelectTrigger><SelectValue placeholder="Any state" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="">Any state</SelectItem>
            {STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-sm px-2">
          <Checkbox name="archived" value="1" defaultChecked={archived} />
          Archived only
        </label>
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      {page.items.length === 0 ? (
        <EmptyState icon={Megaphone} title={archived ? 'No archived campaigns.' : 'No campaigns match.'} />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>State</TableHead><TableHead>List</TableHead><TableHead>Recipients</TableHead><TableHead>Delivered</TableHead><TableHead>Opened</TableHead><TableHead>Bounced</TableHead><TableHead>When</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {page.items.map((c) => {
              const s = stats.get(c.id) ?? EMPTY_STATS
              const when = c.completedAt ?? c.startedAt ?? c.scheduledAt ?? c.createdAt
              const canArchive = !c.archivedAt && (c.state === 'draft' || c.state === 'sent' || c.state === 'cancelled')
              return (
                <TableRow key={c.id}>
                  <TableCell><Link className="underline" href={`/campaigns/${c.id}`}>{c.name}</Link><div className="text-xs text-muted-foreground">{c.subject}</div></TableCell>
                  <TableCell className="flex gap-1"><StateBadge value={c.state} />{c.archivedAt && <StateBadge value="archived" />}</TableCell>
                  <TableCell>{listName.get(c.listId) ?? '—'}</TableCell>
                  <TableCell className="tabular-nums">{c.recipientCount}</TableCell>
                  <TableCell className="tabular-nums">{s.delivered} <span className="text-xs text-muted-foreground">{percent(s.delivered, s.sent)}</span></TableCell>
                  <TableCell className="tabular-nums">{s.opened} <span className="text-xs text-muted-foreground">{percent(s.opened, s.sent)}</span></TableCell>
                  <TableCell className="tabular-nums">{s.bounced} <span className="text-xs text-muted-foreground">{percent(s.bounced, s.sent)}</span></TableCell>
                  <TableCell className="text-xs">{when.toLocaleString()}</TableCell>
                  <TableCell className="text-right">
                    {c.archivedAt ? (
                      <form action={unarchiveCampaignAction}><input type="hidden" name="id" value={c.id} /><Button size="sm" variant="ghost" type="submit">Unarchive</Button></form>
                    ) : (
                      canArchive && <form action={archiveCampaignAction}><input type="hidden" name="id" value={c.id} /><Button size="sm" variant="ghost" type="submit">Archive</Button></form>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      {nextHref && <div className="mt-4"><Link href={nextHref}><Button variant="outline">Next page</Button></Link></div>}
    </>
  )
}
