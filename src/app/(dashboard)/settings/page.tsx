import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'
import { listMembers } from '@/lib/auth/members'
import { listInvitations } from '@/lib/auth/invitations'
import { formErrorMessage } from '@/lib/form-errors'
import { InviteForm } from './invite-form'
import { clearAwsCredentialsAction, removeMemberAction, saveAwsCredentialsAction, setSignupEnabledAction, updateOrganizationAction, updateRoleAction } from './actions'

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { org, role, user } = await requireOrg()
  const { error } = await searchParams
  const canManage = role !== 'member'
  const [members, invitations, credential, instanceSettings] = await Promise.all([
    listMembers(org.id),
    canManage ? listInvitations(org.id) : [],
    prisma.awsCredential.findUnique({ where: { organizationId: org.id }, select: { accessKeyId: true, region: true } }),
    role === 'owner' ? prisma.instanceSettings.findUnique({ where: { id: 'instance' } }) : null,
  ])
  const signupForcedOffByEnv = process.env.ALLOW_SIGNUP === 'false'
  const signupEnabled = instanceSettings?.signupEnabled ?? true
  return (
    <>
      <PageHeader title="Settings" />
      {error && <Alert variant="destructive" className="mb-6"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(error)}</AlertDescription></Alert>}
      <div className="grid gap-6">
        <Card>
          <CardHeader><CardTitle>Organization</CardTitle><CardDescription>The default from address is used when an API call omits `from`. It must belong to a verified identity.</CardDescription></CardHeader>
          <CardContent>
            <form action={updateOrganizationAction} className="grid gap-4 max-w-lg">
              <div className="space-y-1"><Label htmlFor="name">Name</Label><Input id="name" name="name" defaultValue={org.name} required disabled={!canManage} /></div>
              <div className="space-y-1"><Label htmlFor="defaultFrom">Default from address</Label><Input id="defaultFrom" name="defaultFrom" type="email" defaultValue={org.defaultFrom ?? ''} disabled={!canManage} /></div>
              <div className="space-y-1"><Label htmlFor="defaultFromName">Default from name</Label><Input id="defaultFromName" name="defaultFromName" defaultValue={org.defaultFromName ?? ''} disabled={!canManage} /></div>
              {canManage && <Button type="submit" className="w-fit">Save</Button>}
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>AWS credentials</CardTitle><CardDescription>{credential ? `Using access key ${credential.accessKeyId.slice(0, 8)}… in ${credential.region}.` : 'No organization credentials stored. The server falls back to its environment (instance role or AWS_* variables).'}</CardDescription></CardHeader>
          {canManage && (
            <CardContent className="space-y-4">
              <form action={saveAwsCredentialsAction} className="grid gap-4 max-w-lg">
                <div className="space-y-1"><Label htmlFor="accessKeyId">Access key ID</Label><Input id="accessKeyId" name="accessKeyId" required autoComplete="off" /></div>
                <div className="space-y-1"><Label htmlFor="secretAccessKey">Secret access key</Label><Input id="secretAccessKey" name="secretAccessKey" type="password" required autoComplete="off" /></div>
                <div className="space-y-1"><Label htmlFor="region">Region</Label><Input id="region" name="region" placeholder="eu-west-1" defaultValue={credential?.region ?? ''} required /></div>
                <Button type="submit" className="w-fit">Save credentials</Button>
              </form>
              {credential && <form action={clearAwsCredentialsAction}><Button variant="outline" type="submit">Remove stored credentials</Button></form>}
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader><CardTitle>Members</CardTitle></CardHeader>
          <CardContent className="space-y-6">
            <Table>
              <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {members.map((m) => {
                  const canManageRow = canManage && (role === 'owner' || m.role !== 'owner')
                  return (
                    <TableRow key={m.userId}>
                      <TableCell>{m.name}</TableCell>
                      <TableCell>{m.email}</TableCell>
                      <TableCell>
                        {canManageRow ? (
                          <form action={updateRoleAction} className="flex gap-2">
                            <input type="hidden" name="userId" value={m.userId} />
                            <select name="role" defaultValue={m.role} className="h-8 rounded-md border bg-background px-2 text-sm">
                              {role === 'owner' && <option value="owner">Owner</option>}
                              <option value="admin">Admin</option><option value="member">Member</option>
                            </select>
                            <Button size="sm" variant="ghost" type="submit">Update</Button>
                          </form>
                        ) : m.role}
                      </TableCell>
                      <TableCell className="text-right">
                        {(canManageRow || m.userId === user.id) && (
                          <form action={removeMemberAction}><input type="hidden" name="userId" value={m.userId} /><Button size="sm" variant="ghost" type="submit">{m.userId === user.id ? 'Leave' : 'Remove'}</Button></form>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            {canManage && (
              <div className="space-y-3">
                <InviteForm />
                {invitations.length > 0 && <p className="text-sm text-muted-foreground">Pending: {invitations.map((i) => `${i.email} (${i.role})`).join(', ')}</p>}
              </div>
            )}
          </CardContent>
        </Card>

        {role === 'owner' && (
          <Card>
            <CardHeader>
              <CardTitle>New organization signups</CardTitle>
              <CardDescription>
                {signupForcedOffByEnv
                  ? 'Disabled by the ALLOW_SIGNUP environment variable. This setting has no effect until that variable is removed.'
                  : signupEnabled
                    ? 'Anyone with a link to /signup can create a new organization on this deployment.'
                    : 'New organizations cannot be created. Existing members can still log in.'}
              </CardDescription>
            </CardHeader>
            {!signupForcedOffByEnv && (
              <CardContent>
                <form action={setSignupEnabledAction}>
                  <input type="hidden" name="signupEnabled" value={signupEnabled ? 'false' : 'true'} />
                  <Button type="submit" variant={signupEnabled ? 'outline' : 'default'}>{signupEnabled ? 'Disable signups' : 'Enable signups'}</Button>
                </form>
              </CardContent>
            )}
          </Card>
        )}
      </div>
    </>
  )
}
