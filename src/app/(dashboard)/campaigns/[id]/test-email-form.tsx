'use client'

import { useActionState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { sendCampaignTestAction, type FormState } from '../actions'

export function TestEmailForm({ campaignId }: { campaignId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const result = await sendCampaignTestAction(prev, formData)
    if (result.ok) toast.success(result.sent === 1 ? 'Test email queued' : `${result.sent} test emails queued`, { description: 'Sent with the saved draft. Delivery shows up under Messages.' })
    return result
  }, {})
  return (
    <div className="space-y-2">
      <form action={action} className="flex items-end gap-2">
        <input type="hidden" name="id" value={campaignId} />
        <div className="flex-1 space-y-1"><Label htmlFor="to">Send a test email to</Label><Input id="to" name="to" type="text" inputMode="email" autoComplete="email" placeholder="you@example.com, team@example.com" required /></div>
        <Button type="submit" variant="outline" disabled={pending}>Send a Test Email</Button>
      </form>
      {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : <p className="text-xs text-muted-foreground">Separate up to 10 addresses with commas.</p>}
    </div>
  )
}
