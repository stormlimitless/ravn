import Link from 'next/link'
import { AlertTriangle, CheckCircle2, Globe, Eye, Flag, type LucideIcon, Mail, MousePointerClick, PauseCircle, SkipForward, UserMinus, Users } from 'lucide-react'
import type { Campaign } from '@prisma/client'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { prisma } from '@/lib/db/prisma'
import { cursorPage } from '@/lib/api/pagination'
import { EMPTY_STATS, getCampaignStats, percent } from '@/lib/campaigns/stats'
import { getSegment } from '@/lib/segments/segments'
import { getListById } from '@/lib/contacts/lists'
import { cancelCampaignAction, pauseCampaignAction, resumeCampaignAction, sendToRestAction, setArchiveVisibilityAction } from './actions'
import { CampaignLifecycleActions } from './lifecycle-actions'
import { AbTestResults } from './ab-test-results'
import { ProviderBreakdown } from './provider-breakdown'
import { LinkClicksCard } from './link-clicks'

const PAGE = 50

function Stat({ icon: Icon, label, value, sub }: { icon: LucideIcon; label: string; value: number | string; sub?: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardDescription>{label}</CardDescription>
          <Icon className="size-4 text-muted-foreground" />
        </div>
        <CardTitle className="text-2xl tabular-nums sm:text-3xl">{value}</CardTitle>
      </CardHeader>
      {sub && <CardContent className="text-xs text-muted-foreground">{sub}</CardContent>}
    </Card>
  )
}

function ArchiveCard({ campaign, org }: { campaign: Campaign; org: { slug: string; archiveEnabled: boolean } }) {
  const url = `/archive/${org.slug}/${campaign.id}`
  const shown = org.archiveEnabled && !campaign.hideFromArchive
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Globe className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="text-sm">
            <p className="font-medium">Public archive</p>
            <p className="text-muted-foreground">
              {!org.archiveEnabled ? (
                <>The archive is off. Turn it on in <Link href="/settings" className="underline">Settings</Link> to publish sent campaigns.</>
              ) : shown ? (
                <>Readable by anyone at <a href={url} target="_blank" rel="noreferrer" className="underline">{url}</a></>
              ) : (
                'Hidden from the archive.'
              )}
            </p>
          </div>
        </div>
        {org.archiveEnabled && (
          <form action={setArchiveVisibilityAction}>
            <input type="hidden" name="id" value={campaign.id} />
            <input type="hidden" name="hide" value={shown ? '1' : '0'} />
            <Button type="submit" size="sm" variant="outline">{shown ? 'Hide from archive' : 'Show in archive'}</Button>
          </form>
        )}
      </CardContent>
    </Card>
  )
}

export async function CampaignReport({ organizationId, campaign, cursor }: { organizationId: string; campaign: Campaign; cursor?: string }) {
  const [statsMap, list, segment, org] = await Promise.all([
    getCampaignStats(organizationId, [campaign.id]),
    getListById(organizationId, campaign.listId),
    campaign.segmentId ? getSegment(organizationId, campaign.segmentId) : null,
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { slug: true, archiveEnabled: true } }),
  ])
  const s = statsMap.get(campaign.id) ?? EMPTY_STATS
  let cursorValid = true
  if (cursor) cursorValid = !!(await prisma.campaignRecipient.findFirst({ where: { id: cursor, campaignId: campaign.id, organizationId }, select: { id: true } }))
  const rows = !cursorValid
    ? []
    : await prisma.campaignRecipient.findMany({
        where: { campaignId: campaign.id, organizationId },
        include: { contact: { select: { id: true, email: true } }, message: { select: { id: true, state: true, error: true } } },
        orderBy: { id: 'asc' },
        take: PAGE + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      })
  const page = cursorPage(rows, PAGE)
  const canCancel = campaign.state === 'scheduled' || campaign.state === 'sending' || campaign.state === 'paused'

  return (
    <div className="space-y-8">
      {campaign.state === 'paused' && (
        <Alert>
          <PauseCircle />
          <AlertTitle>Sending is paused</AlertTitle>
          <AlertDescription>
            <p>{campaign.pausedReason ?? 'The campaign was paused.'}</p>
            <p>{s.queued} message{s.queued === 1 ? ' is' : 's are'} waiting. Resume to send them, or cancel to drop them.</p>
          </AlertDescription>
        </Alert>
      )}
      {campaign.state === 'sent' && campaign.engagedFirst && !campaign.restReleasedAt && (
        <Alert>
          <Users />
          <AlertTitle>Sent to engaged contacts only</AlertTitle>
          <AlertDescription>
            <p>Contacts who have not opened or clicked anything recently were held back. If the numbers below look healthy, send it to them too.</p>
            <form action={sendToRestAction} className="mt-2">
              <input type="hidden" name="id" value={campaign.id} />
              <Button type="submit" size="sm">Send to the rest</Button>
            </form>
          </AlertDescription>
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
        <Stat icon={Users} label="Recipients" value={campaign.recipientCount} />
        <Stat icon={SkipForward} label="Skipped" value={campaign.skippedCount} sub={percent(campaign.skippedCount, campaign.recipientCount + campaign.skippedCount)} />
        <Stat icon={Mail} label="Sent" value={s.sent} sub={s.queued > 0 ? `${s.queued} queued` : undefined} />
        <Stat icon={CheckCircle2} label="Delivered" value={s.delivered} sub={percent(s.delivered, s.sent)} />
        <Stat icon={Eye} label="Opened" value={s.opened} sub={percent(s.opened, s.sent)} />
        <Stat icon={MousePointerClick} label="Clicked" value={s.clicked} sub={percent(s.clicked, s.sent)} />
        <Stat icon={AlertTriangle} label="Bounced" value={s.bounced} sub={percent(s.bounced, s.sent)} />
        <Stat icon={Flag} label="Complaints" value={s.complained} sub={percent(s.complained, s.sent)} />
        <Stat icon={UserMinus} label="Unsubscribed" value={s.unsubscribed} sub={percent(s.unsubscribed, s.sent)} />
      </div>

      <AbTestResults organizationId={organizationId} campaign={campaign} />
      <LinkClicksCard organizationId={organizationId} campaignId={campaign.id} />
      <ProviderBreakdown organizationId={organizationId} campaignId={campaign.id} />

      {campaign.state === 'sent' && <ArchiveCard campaign={campaign} org={org} />}

      <Card>
        <CardHeader><CardTitle className="text-base">Details</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-2 gap-y-1 text-sm break-words sm:grid-cols-[120px_minmax(0,1fr)]">
          <span className="text-muted-foreground">Subject</span><span>{campaign.subject}</span>
          <span className="text-muted-foreground">From</span><span>{campaign.fromName ? `${campaign.fromName} <${campaign.from}>` : campaign.from}</span>
          <span className="text-muted-foreground">List</span><span>{list ? <Link className="underline" href={`/lists/${list.slug}`}>{list.name}</Link> : '—'}{segment && <span className="text-muted-foreground"> · segment <Link className="underline" href={`/segments/${segment.slug}`}>{segment.name}</Link></span>}{campaign.tagFilter && <span className="text-muted-foreground"> · tag {campaign.tagFilter}</span>}</span>
          {campaign.scheduledAt && <><span className="text-muted-foreground">Scheduled</span><span>{campaign.scheduledAt.toLocaleString()}</span></>}
          {campaign.startedAt && <><span className="text-muted-foreground">Started</span><span>{campaign.startedAt.toLocaleString()}</span></>}
          {campaign.completedAt && <><span className="text-muted-foreground">{campaign.state === 'cancelled' ? 'Cancelled' : 'Completed'}</span><span>{campaign.completedAt.toLocaleString()}</span></>}
          {s.failed > 0 && <><span className="text-muted-foreground">Failed</span><span><Link className="underline" href={`/messages?campaign=${campaign.id}&state=failed`}>{s.failed} messages</Link></span></>}
        </CardContent>
      </Card>

      <div className="flex gap-2">
        {campaign.state === 'sending' && (
          <form action={pauseCampaignAction}>
            <input type="hidden" name="id" value={campaign.id} />
            <Button type="submit" variant="outline">Pause sending</Button>
          </form>
        )}
        {campaign.state === 'paused' && (
          <form action={resumeCampaignAction}>
            <input type="hidden" name="id" value={campaign.id} />
            <Button type="submit">Resume sending</Button>
          </form>
        )}
        {canCancel && (
          <form action={cancelCampaignAction}>
            <input type="hidden" name="id" value={campaign.id} />
            <Button type="submit" variant="outline" className="text-destructive">{campaign.state === 'scheduled' ? 'Cancel campaign' : 'Cancel remaining sends'}</Button>
          </form>
        )}
        <CampaignLifecycleActions campaign={campaign} />
      </div>

      <div>
        <h2 className="text-sm font-medium text-muted-foreground mb-2">Recipients</h2>
        {page.items.length === 0 ? (
          <EmptyState icon={Users} title={campaign.state === 'scheduled' ? 'Recipients are resolved when sending starts.' : 'No recipients.'} />
        ) : (
          <Table>
            <TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>State</TableHead><TableHead>Detail</TableHead></TableRow></TableHeader>
            <TableBody>
              {page.items.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><Link className="underline" href={`/contacts/${r.contact.id}`}>{r.contact.email}</Link></TableCell>
                  <TableCell>{r.message ? <StateBadge value={r.message.state} /> : <StateBadge value="skipped" />}</TableCell>
                  <TableCell className="text-xs">
                    {r.message ? <Link className="underline" href={`/messages/${r.message.id}`}>message</Link> : <span className="text-destructive">{r.error ?? 'skipped'}</span>}
                    {r.message?.error && <span className="ml-2 text-destructive">{r.message.error}</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {page.nextCursor && <div className="mt-4"><Link href={`/campaigns/${campaign.id}?cursor=${page.nextCursor}`} className={buttonVariants({ variant: 'outline' })}>Next page</Link></div>}
      </div>
    </div>
  )
}
