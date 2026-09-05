import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listCampaigns } from '@/lib/campaigns/campaigns'
import { EMPTY_STATS, getCampaignStats, percent } from '@/lib/campaigns/stats'
import { listLists } from '@/lib/contacts/lists'

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const [page, lists] = await Promise.all([listCampaigns(org.id, { cursor: q.cursor, limit: 50 }), listLists(org.id)])
  const stats = await getCampaignStats(org.id, page.items.map((c) => c.id))
  const listName = new Map(lists.map((l) => [l.id, l.name]))
  return (
    <>
      <PageHeader title="Campaigns" description="One email to everyone on a list, paced to your SES send rate." actions={<Link href="/campaigns/new"><Button>New campaign</Button></Link>} />
      {page.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No campaigns yet.</p>
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>State</TableHead><TableHead>List</TableHead><TableHead>Recipients</TableHead><TableHead>Delivered</TableHead><TableHead>Opened</TableHead><TableHead>Bounced</TableHead><TableHead>When</TableHead></TableRow></TableHeader>
          <TableBody>
            {page.items.map((c) => {
              const s = stats.get(c.id) ?? EMPTY_STATS
              const when = c.completedAt ?? c.startedAt ?? c.scheduledAt ?? c.createdAt
              return (
                <TableRow key={c.id}>
                  <TableCell><Link className="underline" href={`/campaigns/${c.id}`}>{c.name}</Link><div className="text-xs text-muted-foreground">{c.subject}</div></TableCell>
                  <TableCell><StateBadge value={c.state} /></TableCell>
                  <TableCell>{listName.get(c.listId) ?? '—'}</TableCell>
                  <TableCell className="tabular-nums">{c.recipientCount}</TableCell>
                  <TableCell className="tabular-nums">{s.delivered} <span className="text-xs text-muted-foreground">{percent(s.delivered, s.sent)}</span></TableCell>
                  <TableCell className="tabular-nums">{s.opened} <span className="text-xs text-muted-foreground">{percent(s.opened, s.sent)}</span></TableCell>
                  <TableCell className="tabular-nums">{s.bounced} <span className="text-xs text-muted-foreground">{percent(s.bounced, s.sent)}</span></TableCell>
                  <TableCell className="text-xs">{when.toLocaleString()}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      {page.nextCursor && <div className="mt-4"><Link href={`/campaigns?cursor=${page.nextCursor}`}><Button variant="outline">Next page</Button></Link></div>}
    </>
  )
}
