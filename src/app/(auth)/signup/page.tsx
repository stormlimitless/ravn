import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { isSignupAllowed } from '@/lib/auth/users'
import { signupAction } from '../actions'

// isSignupAllowed queries the database; DATABASE_URL isn't set during the Docker build's
// static-generation pass, so this route must never be prerendered.
export const dynamic = 'force-dynamic'

const ERRORS: Record<string, string> = { invalid: 'Check the fields: password needs at least 10 characters.', email_taken: 'That email is already registered.', signup_disabled: 'Signup is disabled on this install.' }

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await isSignupAllowed())) redirect('/login')
  const { error } = await searchParams
  return (
    <Card className="w-full max-w-sm">
      <CardHeader><CardTitle>Create your ravn account</CardTitle><CardDescription>You will be the owner of a new organization.</CardDescription></CardHeader>
      <CardContent>
        <form action={signupAction} className="space-y-4">
          {error && <p className="text-sm text-destructive">{ERRORS[error] ?? 'Something went wrong.'}</p>}
          <div className="space-y-1"><Label htmlFor="name">Your name</Label><Input id="name" name="name" required /></div>
          <div className="space-y-1"><Label htmlFor="organizationName">Organization</Label><Input id="organizationName" name="organizationName" required /></div>
          <div className="space-y-1"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" required autoComplete="email" /></div>
          <div className="space-y-1"><Label htmlFor="password">Password</Label><Input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" /></div>
          <Button type="submit" className="w-full">Create account</Button>
          <p className="text-sm text-muted-foreground text-center">Already have an account? <Link className="underline" href="/login">Sign in</Link></p>
        </form>
      </CardContent>
    </Card>
  )
}
