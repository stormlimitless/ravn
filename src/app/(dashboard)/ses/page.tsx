import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'
import { dnsRecordsFor } from '@/lib/ses/setup'
import { formErrorMessage } from '@/lib/form-errors'
import { addIdentityAction, refreshAccountAction, refreshIdentityAction, removeIdentityAction, setDefaultIdentityAction, setMailFromAction, setupEventsAction } from './actions'

export default async function SesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { org, role } = await requireOrg()
  const { error } = await searchParams
  const canManage = role !== 'member'
  const [identities, config, credential] = await Promise.all([
    prisma.sendingIdentity.findMany({ where: { organizationId: org.id }, orderBy: { createdAt: 'asc' } }),
    prisma.sesConfiguration.findUnique({ where: { organizationId: org.id } }),
    prisma.awsCredential.findUnique({ where: { organizationId: org.id }, select: { region: true } }),
  ])
  const region = credential?.region ?? process.env.AWS_REGION ?? 'us-east-1'
  const publicUrl = (process.env.PUBLIC_URL ?? '').replace(/\/$/, '')

  return (
    <>
      <PageHeader title="Amazon SES" description={`Region ${region}. Credentials are managed under Settings.`} />
      {error && <Alert variant="destructive" className="mb-6"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(error)}</AlertDescription></Alert>}
      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>
              {config?.syncedAt
                ? `${config.sandbox ? 'Sandbox: you can only send to verified addresses. ' : 'Production access enabled. '}Quota ${config.quotaSentLast24h ?? 0} / ${config.quotaMax24h ?? '?'} per 24h, max ${config.maxSendRate ?? '?'} per second. Synced ${config.syncedAt.toLocaleString()}.`
                : 'Account status has not been fetched yet.'}
            </CardDescription>
          </CardHeader>
          {canManage && (
            <CardContent className="flex gap-3">
              <form action={refreshAccountAction}><Button variant="outline" type="submit">Refresh account status</Button></form>
              {config?.sandbox && <a className="text-sm underline self-center" href="https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html" target="_blank" rel="noreferrer">How to request production access</a>}
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader><CardTitle>Sending identities</CardTitle><CardDescription>Verify a domain (recommended) or a single email address. Domains need the DNS records below.</CardDescription></CardHeader>
          <CardContent className="space-y-6">
            {identities.map((identity) => {
              const records = dnsRecordsFor(identity, region)
              return (
                <div key={identity.id} className="rounded-lg border p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-medium">{identity.value}</span>
                    <StateBadge value={identity.status} />
                    <span className="text-xs text-muted-foreground">{identity.type}</span>
                    {identity.isDefault && <span className="text-xs rounded bg-muted px-2 py-0.5">default</span>}
                    {identity.dkimStatus && <span className="text-xs text-muted-foreground">DKIM {identity.dkimStatus}</span>}
                    {canManage && (
                      <div className="ml-auto flex gap-2">
                        <form action={refreshIdentityAction}><input type="hidden" name="id" value={identity.id} /><Button size="sm" variant="outline" type="submit">Check status</Button></form>
                        {!identity.isDefault && <form action={setDefaultIdentityAction}><input type="hidden" name="id" value={identity.id} /><Button size="sm" variant="ghost" type="submit">Make default</Button></form>}
                        <form action={removeIdentityAction}><input type="hidden" name="id" value={identity.id} /><Button size="sm" variant="ghost" type="submit">Remove</Button></form>
                      </div>
                    )}
                  </div>
                  {identity.lastError && <p className="text-sm text-destructive">{identity.lastError}</p>}
                  {records.length > 0 && (
                    <Table>
                      <TableHeader><TableRow><TableHead>Type</TableHead><TableHead>Name</TableHead><TableHead>Value</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {records.map((r) => (
                          <TableRow key={r.name + r.type}>
                            <TableCell className="font-mono text-xs">{r.type}</TableCell>
                            <TableCell className="font-mono text-xs whitespace-normal break-all">{r.name}</TableCell>
                            <TableCell className="font-mono text-xs whitespace-normal break-all">{r.value}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                  {identity.type === 'domain' && canManage && (
                    <form action={setMailFromAction} className="flex gap-2 items-center">
                      <input type="hidden" name="id" value={identity.id} />
                      <Input name="mailFromDomain" placeholder={`mail.${identity.value}`} defaultValue={identity.mailFromDomain ?? ''} aria-label="Custom MAIL FROM domain" className="w-64 h-8 text-sm" />
                      <Button size="sm" variant="outline" type="submit">Set custom MAIL FROM domain</Button>
                    </form>
                  )}
                </div>
              )
            })}
            {canManage && (
              <form action={addIdentityAction} className="flex gap-2">
                <Input name="value" placeholder="acme.io or hello@acme.io" aria-label="Domain or email address" required className="w-80" />
                <Button type="submit">Add identity</Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Event publishing</CardTitle>
            <CardDescription>Creates configuration set, SNS topic and an HTTPS subscription back to this server so deliveries, bounces and complaints show up per message.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {config ? (
              <>
                <div className="flex items-center gap-3"><StateBadge value={config.status} /><span>Configuration set <code>{config.configurationSetName}</code></span></div>
                {config.snsTopicArn && <div>Topic <code className="break-all">{config.snsTopicArn}</code></div>}
                <div>Webhook <code className="break-all">{publicUrl}/api/ses/events/{org.id}/…</code></div>
                {config.status === 'pending' && <p className="text-muted-foreground">Waiting for SNS to confirm the subscription. The server must be reachable at PUBLIC_URL over HTTPS.</p>}
                {config.lastError && <p className="text-destructive">{config.lastError}</p>}
              </>
            ) : (
              <p className="text-muted-foreground">Not set up yet.</p>
            )}
            {canManage && <form action={setupEventsAction}><Button type="submit" variant={config ? 'outline' : 'default'}>{config ? 'Run setup again' : 'Set up event publishing'}</Button></form>}
          </CardContent>
        </Card>
      </div>
    </>
  )
}
