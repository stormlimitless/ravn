'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { sendCampaignTestAction, type FormState } from '../actions'

export function TestEmailForm({ campaignId }: { campaignId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(sendCampaignTestAction, {})
  return (
    <div className="space-y-2">
      <form action={action} className="flex items-end gap-2">
        <input type="hidden" name="id" value={campaignId} />
        <div className="flex-1 space-y-1"><Label htmlFor="to">Send a test email to</Label><Input id="to" name="to" type="email" placeholder="you@example.com" required /></div>
        <Button type="submit" variant="outline" disabled={pending}>Send a Test Email</Button>
      </form>
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      {state.ok && <p className="text-sm text-emerald-700">Queued with the saved draft content. Check Messages for delivery status.</p>}
    </div>
  )
}
