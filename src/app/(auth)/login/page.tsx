import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { isSignupAllowed } from '@/lib/auth/users'
import { loginAction } from '../actions'

// isSignupAllowed queries the database; DATABASE_URL isn't set during the Docker build's
// static-generation pass, so this route must never be prerendered.
export const dynamic = 'force-dynamic'

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  const signupAllowed = await isSignupAllowed()
  return (
    <Card className="w-full max-w-sm">
      <CardHeader><CardTitle>Sign in to ravn</CardTitle></CardHeader>
      <CardContent>
        <form action={loginAction} className="space-y-4">
          {error && <p className="text-sm text-destructive">Invalid email or password.</p>}
          <div className="space-y-1"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" required autoComplete="email" /></div>
          <div className="space-y-1"><Label htmlFor="password">Password</Label><Input id="password" name="password" type="password" required autoComplete="current-password" /></div>
          <Button type="submit" className="w-full">Sign in</Button>
          {signupAllowed && <p className="text-sm text-muted-foreground text-center">No account? <Link className="underline" href="/signup">Create one</Link></p>}
        </form>
      </CardContent>
    </Card>
  )
}
