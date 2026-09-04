import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getInvitation } from '@/lib/auth/invitations'
import { getCurrentUser } from '@/lib/auth/current-user'
import { acceptInviteAction } from '../../actions'

const ERRORS: Record<string, string> = {
  invalid: 'Could not accept the invitation.',
  wrong_account: 'You are signed in with a different email than this invitation was sent to. Sign out and open the link again.',
  existing_account: 'An account already exists for this email. Sign in first, then open this link again.',
}

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params
  const { error } = await searchParams
  const invitation = await getInvitation(token)
  const current = await getCurrentUser()
  if (!invitation) {
    return <Card className="w-full max-w-sm"><CardHeader><CardTitle>Invitation not valid</CardTitle><CardDescription>This link has expired or was already used.</CardDescription></CardHeader></Card>
  }
  return (
    <Card className="w-full max-w-sm">
      <CardHeader><CardTitle>Join {invitation.organization.name}</CardTitle><CardDescription>Invitation for {invitation.email}.</CardDescription></CardHeader>
      <CardContent>
        <form action={acceptInviteAction} className="space-y-4">
          <input type="hidden" name="token" value={token} />
          {error && <p className="text-sm text-destructive">{ERRORS[error] ?? ERRORS.invalid}</p>}
          {!current && (
            <>
              <div className="space-y-1"><Label htmlFor="name">Your name</Label><Input id="name" name="name" required /></div>
              <div className="space-y-1"><Label htmlFor="password">Password</Label><Input id="password" name="password" type="password" required minLength={10} /></div>
            </>
          )}
          <Button type="submit" className="w-full">{current ? `Join as ${current.email}` : 'Create account and join'}</Button>
        </form>
      </CardContent>
    </Card>
  )
}
