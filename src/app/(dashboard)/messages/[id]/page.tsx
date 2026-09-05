import { notFound } from 'next/navigation'
import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'

export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { org } = await requireOrg()
  const m = await prisma.message.findFirst({ where: { id, organizationId: org.id }, include: { events: { orderBy: { occurredAt: 'asc' } }, templateVersion: { include: { template: { select: { slug: true } } } } } })
  if (!m) notFound()
  const timeline = [
    { label: 'Queued', at: m.queuedAt },
    ...(m.sentAt ? [{ label: 'Sent to SES', at: m.sentAt }] : []),
    ...m.events.map((e) => ({ label: e.type, at: e.occurredAt, detail: e.type === 'click' ? String((e.payload as { click?: { link?: string } })?.click?.link ?? '') : e.type === 'bounce' ? String((e.payload as { bounce?: { bounceType?: string } })?.bounce?.bounceType ?? '') : '' })),
    ...(m.failedAt ? [{ label: 'Failed', at: m.failedAt, detail: m.error ?? '' }] : []),
  ]
  return (
    <>
      <PageHeader title={m.subject} description={`Message ${m.id}`} actions={<StateBadge value={m.state} />} />
      <div className="grid xl:grid-cols-[1fr_360px] gap-6">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Envelope</CardTitle></CardHeader>
            <CardContent className="text-sm grid grid-cols-[120px_1fr] gap-y-1">
              <span className="text-muted-foreground">From</span><span>{m.fromName ? `${m.fromName} <${m.from}>` : m.from}</span>
              <span className="text-muted-foreground">To</span><span>{m.to.join(', ')}</span>
              {m.cc.length > 0 && <><span className="text-muted-foreground">Cc</span><span>{m.cc.join(', ')}</span></>}
              {m.bcc.length > 0 && <><span className="text-muted-foreground">Bcc</span><span>{m.bcc.join(', ')}</span></>}
              {m.replyTo && <><span className="text-muted-foreground">Reply-To</span><span>{m.replyTo}</span></>}
              {m.templateVersion && <><span className="text-muted-foreground">Template</span><span>{m.templateVersion.template.slug} v{m.templateVersion.version}</span></>}
              {m.campaignId && <><span className="text-muted-foreground">Campaign</span><span><Link className="underline" href={`/campaigns/${m.campaignId}`}>{m.campaignId}</Link></span></>}
              {m.contactId && <><span className="text-muted-foreground">Contact</span><span><Link className="underline" href={`/contacts/${m.contactId}`}>{m.contactId}</Link></span></>}
              {m.scheduledFor && <><span className="text-muted-foreground">Slot</span><span>{m.scheduledFor.toLocaleString()}</span></>}
              {m.sesMessageId && <><span className="text-muted-foreground">SES id</span><code className="text-xs break-all">{m.sesMessageId}</code></>}
              {m.tags.length > 0 && <><span className="text-muted-foreground">Tags</span><span>{m.tags.join(', ')}</span></>}
              {m.metadata && <><span className="text-muted-foreground">Metadata</span><pre className="text-xs">{JSON.stringify(m.metadata, null, 2)}</pre></>}
              {m.error && <><span className="text-muted-foreground">Error</span><span className="text-destructive">{m.error}</span></>}
            </CardContent>
          </Card>
          <Tabs defaultValue="html">
            <TabsList><TabsTrigger value="html">HTML</TabsTrigger><TabsTrigger value="text">Text</TabsTrigger></TabsList>
            <TabsContent value="html"><iframe title="content" sandbox="" srcDoc={m.html} className="w-full h-[600px] rounded border bg-white" /></TabsContent>
            <TabsContent value="text"><pre className="text-xs whitespace-pre-wrap rounded border p-3">{m.text}</pre></TabsContent>
          </Tabs>
        </div>
        <Card>
          <CardHeader><CardTitle className="text-base">Timeline</CardTitle></CardHeader>
          <CardContent>
            <ol className="space-y-3 text-sm">
              {timeline.map((t, i) => (
                <li key={i} className="border-l-2 pl-3">
                  <div className="font-medium capitalize">{t.label}</div>
                  <div className="text-xs text-muted-foreground">{t.at.toLocaleString()}</div>
                  {'detail' in t && t.detail && <div className="text-xs break-all">{t.detail}</div>}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
