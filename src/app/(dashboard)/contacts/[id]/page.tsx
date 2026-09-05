import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'
import { getContact } from '@/lib/contacts/contacts'
import { listLists } from '@/lib/contacts/lists'
import { listContactEvents } from '@/lib/events/events'
import { listRuns } from '@/lib/automations/runs'
import { parseSteps } from '@/lib/automations/schemas'
import { formErrorMessage } from '@/lib/form-errors'
import { addTagAction, deleteContactAction, removeTagAction, setMembershipAction, unsubscribeAllAction } from '../actions'

export default async function ContactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params
  const q = await searchParams
  const { org } = await requireOrg()
  const contact = await getContact(org.id, id)
  if (!contact) notFound()
  const [lists, messages, events, runs] = await Promise.all([
    listLists(org.id),
    prisma.message.findMany({ where: { organizationId: org.id, contactId: id }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, subject: true, state: true, createdAt: true, campaignId: true, automationRunId: true } }),
    listContactEvents(org.id, id, 50),
    listRuns(org.id, { contactId: id, limit: 20 }),
  ])
  const memberOf = new Set(contact.memberships.map((m) => m.listId))
  const available = lists.filter((l) => !memberOf.has(l.id))
  const attributes = Object.entries(contact.attributes as Record<string, unknown>)
  const name = [contact.firstName, contact.lastName].filter(Boolean).join(' ')
  const active = contact.status === 'active'

  return (
    <>
      <PageHeader title={contact.email} description={name || 'No name'} actions={<StateBadge value={contact.status} />} />
      {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(q.error)}</AlertDescription></Alert>}
      {!active && (
        <Alert className="mb-4">
          <AlertTitle>Excluded from campaigns</AlertTitle>
          <AlertDescription>This contact is {contact.status}. Unsubscribed, bounced and complained contacts never receive campaigns, so they cannot be added to a list.</AlertDescription>
        </Alert>
      )}
      <div className="grid xl:grid-cols-[1fr_360px] gap-6">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Lists</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {contact.memberships.length === 0 ? <p className="text-sm text-muted-foreground">Not on any list.</p> : (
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
                  <select name="listId" className="h-9 rounded-md border bg-background px-2 text-sm" aria-label="Add to list">
                    {available.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                  <Button type="submit" variant="outline" size="sm">Add to list</Button>
                </form>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Attributes</CardTitle></CardHeader>
            <CardContent>
              {attributes.length === 0 ? <p className="text-sm text-muted-foreground">No attributes.</p> : (
                <dl className="text-sm grid grid-cols-[160px_1fr] gap-y-1">
                  {attributes.map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-muted-foreground font-mono text-xs">{k}</dt>
                      <dd>{String(v)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Messages</CardTitle></CardHeader>
            <CardContent>
              {messages.length === 0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : (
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
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Automations</CardTitle></CardHeader>
            <CardContent>
              {runs.items.length === 0 ? <p className="text-sm text-muted-foreground">No automation runs.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Automation</TableHead><TableHead>State</TableHead><TableHead>Step</TableHead><TableHead>Next</TableHead><TableHead>Reason</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {runs.items.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell><Link className="underline" href={`/automations/${r.automationId}`}>{r.automation.name}</Link></TableCell>
                        <TableCell><StateBadge value={r.state} /></TableCell>
                        <TableCell className="text-xs">{Math.min(r.stepIndex + 1, parseSteps(r.stepsSnapshot).length)} of {parseSteps(r.stepsSnapshot).length}</TableCell>
                        <TableCell className="text-xs">{r.state === 'running' && r.nextAt ? r.nextAt.toLocaleString() : '—'}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{r.stopReason ?? r.error ?? ''}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Events</CardTitle></CardHeader>
            <CardContent>
              {events.length === 0 ? <p className="text-sm text-muted-foreground">No events yet.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Occurred</TableHead><TableHead>Properties</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {events.map((e) => (
                      <TableRow key={e.id}>
                        <TableCell><code className="text-xs">{e.name}</code></TableCell>
                        <TableCell className="text-xs">{e.occurredAt.toLocaleString()}</TableCell>
                        <TableCell className="text-xs">
                          <details><summary className="cursor-pointer text-muted-foreground">show</summary><pre className="mt-1 whitespace-pre-wrap font-mono">{JSON.stringify(e.properties, null, 2)}</pre></details>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Details</CardTitle></CardHeader>
            <CardContent className="text-sm grid grid-cols-[90px_1fr] gap-y-1">
              <span className="text-muted-foreground">Source</span><span>{contact.source}</span>
              <span className="text-muted-foreground">Added</span><span>{contact.createdAt.toLocaleString()}</span>
              <span className="text-muted-foreground">Updated</span><span>{contact.updatedAt.toLocaleString()}</span>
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
