'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { moveCampaignsAction, type FormState } from './actions'

export function CampaignFolderPicker({ campaignId, folderId, folders }: { campaignId: string; folderId: string | null; folders: Array<{ id: string; name: string }> }) {
  const [state, action, pending] = useActionState<FormState, FormData>(moveCampaignsAction, {})
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="ids" value={campaignId} />
      <Select name="folderId" defaultValue={folderId ?? ''}>
        <SelectTrigger size="sm"><SelectValue placeholder="Unfiled" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="">Unfiled</SelectItem>
          {folders.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>Move</Button>
      {state.error && <span className="text-sm text-destructive">{state.error}</span>}
      {state.ok && <span className="text-sm text-muted-foreground">Moved.</span>}
    </form>
  )
}
