'use client'

import { useActionState } from 'react'
import { FolderInput } from 'lucide-react'
import { toast } from 'sonner'
import { HiddenIds, useSelection } from '@/components/selection'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { moveCampaignsAction, type FormState } from './actions'

export function BulkMoveToolbar({ folders }: { folders: Array<{ id: string; name: string }> }) {
  const { ids, clear } = useSelection()
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const next = await moveCampaignsAction(prev, formData)
    if (next.ok) {
      const n = formData.getAll('ids').length
      toast.success(`Moved ${n === 1 ? '1 campaign' : `${n} campaigns`}`)
      clear()
    }
    return next
  }, {})

  if (ids.size === 0) return null

  return (
    <form action={action} className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
      <HiddenIds />
      <FolderInput className="size-4 text-muted-foreground" />
      <span className="text-sm tabular-nums">{ids.size} selected</span>
      <Select name="folderId" defaultValue="">
        <SelectTrigger size="sm" className="ml-auto"><SelectValue placeholder="Unfiled" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="">Unfiled</SelectItem>
          {folders.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button type="submit" size="sm" disabled={pending}>Move</Button>
      <Button type="button" size="sm" variant="ghost" onClick={clear}>Clear</Button>
      {state.error && <p className="w-full text-sm text-destructive">{state.error}</p>}
    </form>
  )
}
