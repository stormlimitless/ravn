'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { submitFormAction, type SubmitState } from './actions'

export function PublicFormRenderer({
  slug,
  heading,
  description,
  submitLabel,
  collectFirstName,
  collectLastName,
}: {
  slug: string
  heading: string
  description: string | null
  submitLabel: string
  collectFirstName: boolean
  collectLastName: boolean
}) {
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitFormAction, {})

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{heading}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        {state.ok ? (
          <p className="text-sm text-emerald-700">Thanks for subscribing!</p>
        ) : (
          <form action={action} className="space-y-3">
            <input type="hidden" name="slug" value={slug} />
            {/* Honeypot: hidden from sighted and screen-reader users alike; a filled value marks the submission as a bot. */}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 opacity-0" />
            {collectFirstName && <div className="space-y-1"><Label htmlFor="firstName">First name</Label><Input id="firstName" name="firstName" required /></div>}
            {collectLastName && <div className="space-y-1"><Label htmlFor="lastName">Last name</Label><Input id="lastName" name="lastName" required /></div>}
            <div className="space-y-1"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" required /></div>
            {state.error && <p className="text-sm text-destructive">{state.error}</p>}
            <Button type="submit" className="w-full" disabled={pending}>{submitLabel}</Button>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
