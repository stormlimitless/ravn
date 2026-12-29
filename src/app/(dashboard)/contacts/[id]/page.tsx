import Link from 'next/link'
import { notFound } from 'next/navigation'
import { StateBadge } from '@/components/state-badge'
import { JsonDetails } from '@/components/json-details'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState } from '@/components/empty-state'
import { format, formatDistanceToNow } from 'date-fns'
import { Workflow, Activity, Mail, List as ListIcon } from 'lucide-react'
import { percent } from '@/lib/campaigns/stats'
import { contactTimeline } from '@/lib/contacts/timeline'
import { EditProfileDialog } from './edit-profile-dialog'
import { Timeline } from './timeline'
import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'
import { getContact } from '@/lib/contacts/contacts'
import { listLists } from '@/lib/contacts/lists'
import { addressIssue, describeAddressIssue } from '@/lib/contacts/address-quality'
import { listContactEvents } from '@/lib/events/events'
import { listRuns } from '@/lib/automations/runs'
import { stepCountOf } from '@/lib/api/views'
import { formErrorMessage } from '@/lib/form-errors'
import { addTagAction, deleteContactAction, removeTagAction, setMembershipAction, unsubscribeAllAction } from '../actions'

export default async function ContactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params
  const q = await searchParams
  const { org } = await requireOrg()
  const contact = await getContact(org.id, id)
  if (!contact) notFound()
  const [lists, messages, events, runs, timeline] = await Promise.all([
    listLists(org.id),
    prisma.message.findMany({ where: { organizationId: org.id, contactId: id }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, subject: true, state: true, createdAt: true, campaignId: true, automationRunId: true } }),
    listContactEvents(org.id, id, 50),
    listRuns(org.id, { contactId: id, limit: 20 }),
    contactTimeline(org.id, id),
  ])
  const { engagement } = timeline
  const memberOf = new Set(contact.memberships.map((m) => m.listId))
  const available = lists.filter((l) => !memberOf.has(l.id))
  const attributes = Object.entries(contact.attributes as Record<string, unknown>)
  const name = [contact.firstName, contact.lastName].filter(Boolean).join(' ')
  const active = contact.status === 'active'
  const issue = addressIssue(contact.email)

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center">
        <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand/10 text-lg font-semibold text-brand ring-1 ring-brand/20">
          {(contact.firstName?.[0] ?? '') + (contact.lastName?.[0] ?? '') || contact.email[0].toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate font-heading text-2xl font-semibold">{name || contact.email}</h1>
            <StateBadge value={contact.status} />
          </div>
          <p className="truncate text-sm text-muted-foreground">{name ? contact.email : 'No name'} · Added {format(contact.createdAt, 'MMM d, yyyy')}</p>
        </div>
        <EditProfileDialog id={contact.id} firstName={contact.firstName ?? ''} lastName={contact.lastName ?? ''} attributes={contact.attributes as Record<string, unknown>} />
      </div>
      <dl className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['Emails received', engagement.received.toLocaleString()],
          ['Opened', engagement.received ? `${percent(engagement.opened, engagement.received)}` : '—'],
          ['Clicked', engagement.received ? `${percent(engagement.clicked, engagement.received)}` : '—'],
          ['Last opened', engagement.lastOpenedAt ? formatDistanceToNow(engagement.lastOpenedAt, { addSuffix: true }) : 'Never'],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 font-heading text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(q.error)}</AlertDescription></Alert>}
      {!active && (
        <Alert className="mb-4">
          <AlertTitle>Excluded from campaigns</AlertTitle>
          <AlertDescription>This contact is {contact.status}. Unsubscribed, bounced and complained contacts never receive campaigns, so they cannot be added to a list.</AlertDescription>
        </Alert>
      )}
      {issue && (
        <Alert className="mb-4">
          <AlertTitle>Check this address</AlertTitle>
          <AlertDescription>This looks like a {describeAddressIssue(issue)}. Mail to it is likely to bounce, go unread or draw complaints. CSV imports skip addresses like this.</AlertDescription>
        </Alert>
      )}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card>
            <CardContent className="pt-4">
              <Tabs defaultValue="activity">
                <TabsList className="max-w-full justify-start overflow-x-auto">
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                  <TabsTrigger value="lists">Lists ({contact.memberships.length})</TabsTrigger>
                  <TabsTrigger value="attributes">Attributes ({attributes.length})</TabsTrigger>
                  <TabsTrigger value="messages">Messages ({messages.length})</TabsTrigger>
                  <TabsTrigger value="automations">Automations ({runs.items.length})</TabsTrigger>
                  <TabsTrigger value="events">Events ({events.length})</TabsTrigger>
                </TabsList>

                <TabsContent value="activity" className="pt-5">
                  <Timeline items={timeline.items} />
                </TabsContent>

                <TabsContent value="lists" className="space-y-4 pt-4">
                  {contact.memberships.length === 0 ? <EmptyState icon={ListIcon} title="Not on any list." /> : (
                    <Table>
                      <TableHeader><TableRow><TableHead>List</TableHead><TableHead>Status</TableHead><TableHead>Since</TableHead><TableHead /></TableRow></TableHeader>
                      <TableBody>
                        {contact.memberships.map((m) => (
                          <TableRow key={m.id}>
                            <TableCell><Link className="underline" href={`/lists/${m.list.slug}`}>{m.list.name}</Link></TableCell>
                            <TableCell><StateBadge value={m.status} /></TableCell>
                            <TableCell className="text-xs">{(m.status === 'subscribed' ? m.subscribedAt : m.unsubscribedAt ?? m.subscribedAt).toLocaleDateString()}</TableCell>
                            <TableCell className="text-right">
                              {(m.status === 'subscribed' || active) && (
                                <form action={setMembershipAction}>
                                  <input type="hidden" name="id" value={contact.id} />
                                  <input type="hidden" name="listId" value={m.listId} />
                                  <input type="hidden" name="action" value={m.status === 'subscribed' ? 'unsubscribe' : 'subscribe'} />
                                  <Button size="sm" variant="ghost" type="submit">{m.status === 'subscribed' ? 'Unsubscribe' : 'Subscribe'}</Button>
                                </form>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                  {active && available.length > 0 && (
                    <form action={setMembershipAction} className="flex gap-2">
                      <input type="hidden" name="id" value={contact.id} />
                      <input type="hidden" name="action" value="subscribe" />
                      <Select name="listId" defaultValue={available[0]?.id}>
                        <SelectTrigger aria-label="Add to list"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {available.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Button type="submit" variant="outline" size="sm">Add to list</Button>
                    </form>
                  )}
                </TabsContent>

                <TabsContent value="attributes" className="pt-4">
                  {attributes.length === 0 ? <EmptyState title="No attributes." description="Add them with Edit profile, the API or a CSV import." /> : (
                    <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-2 gap-y-1 text-sm break-words sm:grid-cols-[160px_minmax(0,1fr)]">
                      {attributes.map(([k, v]) => (
                        <div key={k} className="contents">
                          <dt className="text-muted-foreground font-mono text-xs">{k}</dt>
                          <dd>{String(v)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </TabsContent>

                <TabsContent value="messages" className="pt-4">
                  {messages.length === 0 ? <EmptyState icon={Mail} title="No messages yet." /> : (
                    <Table>
                      <TableHeader><TableRow><TableHead>State</TableHead><TableHead>Subject</TableHead><TableHead>Sent</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {messages.map((m) => (
                          <TableRow key={m.id}>
                            <TableCell><StateBadge value={m.state} /></TableCell>
                            <TableCell><Link className="underline" href={`/messages/${m.id}`}>{m.subject}</Link>{m.campaignId && <Link className="ml-2 text-xs text-muted-foreground underline" href={`/campaigns/${m.campaignId}`}>campaign</Link>}{m.automationRunId && <span className="ml-2 text-xs text-muted-foreground">automation</span>}</TableCell>
                            <TableCell className="text-xs">{m.createdAt.toLocaleString()}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </TabsContent>

                <TabsContent value="automations" className="pt-4">
                  {runs.items.length === 0 ? <EmptyState icon={Workflow} title="No automation runs." /> : (
                    <Table>
                      <TableHeader><TableRow><TableHead>Automation</TableHead><TableHead>State</TableHead><TableHead>Step</TableHead><TableHead>Next</TableHead><TableHead>Reason</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {runs.items.map((r) => (
                          <TableRow key={r.id}>
                            <TableCell><Link className="underline" href={`/automations/${r.automationId}`}>{r.automation.name}</Link></TableCell>
                            <TableCell><StateBadge value={r.state} /></TableCell>
                            <TableCell className="text-xs">{Math.min(r.stepIndex, stepCountOf(r.stepsSnapshot))} of {stepCountOf(r.stepsSnapshot)}</TableCell>
                            <TableCell className="text-xs">{r.state === 'running' && r.nextAt ? r.nextAt.toLocaleString() : '—'}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{r.stopReason ?? r.error ?? ''}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </TabsContent>

                <TabsContent value="events" className="pt-4">
                  {events.length === 0 ? <EmptyState icon={Activity} title="No events yet." /> : (
                    <Table>
                      <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Occurred</TableHead><TableHead>Properties</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {events.map((e) => (
                          <TableRow key={e.id}>
                            <TableCell><code className="text-xs">{e.name}</code></TableCell>
                            <TableCell className="text-xs">{e.occurredAt.toLocaleString()}</TableCell>
                            <TableCell className="text-xs">
                              <JsonDetails value={e.properties} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Details</CardTitle></CardHeader>
            <CardContent className="text-sm grid grid-cols-[90px_1fr] gap-y-1">
              <span className="text-muted-foreground">Source</span><span>{contact.source}</span>
              <span className="text-muted-foreground">Added</span><span>{format(contact.createdAt, 'MMM d, yyyy, h:mm a')}</span>
              <span className="text-muted-foreground">Updated</span><span>{format(contact.updatedAt, 'MMM d, yyyy, h:mm a')}</span>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Tags</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {contact.tags.length === 0 && <span className="text-sm text-muted-foreground">No tags.</span>}
                {contact.tags.map((t) => (
                  <form key={t} action={removeTagAction} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs">
                    <input type="hidden" name="id" value={contact.id} />
                    <input type="hidden" name="tag" value={t} />
                    {t}
                    <button type="submit" aria-label={`Remove tag ${t}`} className="text-muted-foreground hover:text-foreground">×</button>
                  </form>
                ))}
              </div>
              <form action={addTagAction} className="flex gap-2">
                <input type="hidden" name="id" value={contact.id} />
                <Input name="tag" placeholder="New tag" required maxLength={64} className="w-40" aria-label="New tag" />
                <Button type="submit" variant="outline" size="sm">Add tag</Button>
              </form>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Actions</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {active && (
                <form action={unsubscribeAllAction}><input type="hidden" name="id" value={contact.id} /><Button type="submit" variant="outline" size="sm" className="w-full">Unsubscribe from everything</Button></form>
              )}
              <form action={deleteContactAction}><input type="hidden" name="id" value={contact.id} /><Button type="submit" variant="ghost" size="sm" className="w-full text-destructive">Delete contact</Button></form>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}
