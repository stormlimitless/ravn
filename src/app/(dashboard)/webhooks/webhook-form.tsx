'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { WEBHOOK_EVENT_TYPES } from '@/lib/webhooks/schemas'
import { deleteWebhookAction, rotateSecretAction, saveWebhookAction, setWebhookStateAction, type FormState } from './actions'

export type WebhookFormValues = { id: string; url: string; description: string; events: string[]; state?: 'active' | 'disabled' }

export function WebhookForm({ mode, initial }: { mode: 'create' | 'edit'; initial: WebhookFormValues }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveWebhookAction, {})
  const [rotateState, rotateAction, rotatePending] = useActionState<FormState, FormData>(rotateSecretAction, {})
  const secret = state.secret ?? rotateState.secret

  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4">
        <input type="hidden" name="id" value={initial.id} />
        <div className="space-y-1">
          <Label htmlFor="url">Endpoint URL</Label>
          <Input id="url" name="url" type="url" placeholder="https://example.com/webhooks/ravn" defaultValue={initial.url} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="description">Description</Label>
          <Textarea id="description" name="description" placeholder="Optional note about what this endpoint is for" defaultValue={initial.description} rows={2} />
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Events</legend>
          {WEBHOOK_EVENT_TYPES.map((type) => (
            <div key={type} className="flex items-center gap-2">
              <input type="checkbox" id={`event-${type}`} name="events" value={type} defaultChecked={initial.events.includes(type)} className="h-4 w-4 rounded border-input" />
              <Label htmlFor={`event-${type}`} className="font-normal">{type}</Label>
            </div>
          ))}
        </fieldset>
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.ok && <p className="text-sm text-emerald-700">Saved.</p>}
        <Button type="submit" disabled={pending}>Save endpoint</Button>
      </form>

      {secret && (
        <div className="rounded border p-3 space-y-1">
          <p className="text-sm font-medium">Signing secret</p>
          <code className="block break-all rounded bg-muted p-2 text-sm select-all">{secret}</code>
          <p className="text-xs text-muted-foreground">This secret will not be shown again.</p>
        </div>
      )}

      {mode === 'edit' && (
        <div className="flex flex-wrap items-center gap-2">
          <form action={rotateAction}>
            <input type="hidden" name="id" value={initial.id} />
            <Button type="submit" variant="outline" disabled={rotatePending}>Rotate secret</Button>
          </form>
          {rotateState.error && <p className="text-sm text-destructive">{rotateState.error}</p>}
          <form action={setWebhookStateAction}>
            <input type="hidden" name="id" value={initial.id} />
            <input type="hidden" name="state" value={initial.state === 'disabled' ? 'active' : 'disabled'} />
            <Button type="submit" variant="outline">{initial.state === 'disabled' ? 'Enable' : 'Disable'}</Button>
          </form>
          <form action={deleteWebhookAction}>
            <input type="hidden" name="id" value={initial.id} />
            <Button type="submit" variant="ghost" className="text-destructive">Delete</Button>
          </form>
        </div>
      )}
    </div>
  )
}
