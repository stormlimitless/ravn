'use client'

import { createContext, useActionState, useContext, useMemo, useState } from 'react'
import { FolderInput } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { moveCampaignsAction, type FormState } from './actions'

type Selection = { ids: ReadonlySet<string>; toggle: (id: string) => void; setMany: (ids: string[], on: boolean) => void; clear: () => void }

const SelectionContext = createContext<Selection | null>(null)

function useSelection(): Selection {
  const ctx = useContext(SelectionContext)
  if (!ctx) throw new Error('Campaign selection components must be rendered inside <CampaignSelection>.')
  return ctx
}

// A client provider wrapping the server-rendered table, so the page stays a server component and
// only the checkboxes and the move toolbar ship to the browser.
export function CampaignSelection({ children }: { children: React.ReactNode }) {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set())
  const value = useMemo<Selection>(
    () => ({
      ids,
      toggle: (id) => setIds((prev) => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next }),
      setMany: (list, on) => setIds((prev) => { const next = new Set(prev); for (const id of list) { if (on) next.add(id); else next.delete(id) } return next }),
      clear: () => setIds(new Set()),
    }),
    [ids],
  )
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>
}

export function SelectCampaign({ id, label }: { id: string; label: string }) {
  const { ids, toggle } = useSelection()
  return <Checkbox checked={ids.has(id)} onCheckedChange={() => toggle(id)} aria-label={`Select ${label}`} />
}

export function SelectAllCampaigns({ ids: pageIds }: { ids: string[] }) {
  const { ids, setMany } = useSelection()
  const all = pageIds.length > 0 && pageIds.every((id) => ids.has(id))
  return <Checkbox checked={all} onCheckedChange={(on) => setMany(pageIds, on)} aria-label="Select every campaign on this page" />
}

export function BulkMoveToolbar({ folders }: { folders: Array<{ id: string; name: string }> }) {
  const { ids, clear } = useSelection()
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const next = await moveCampaignsAction(prev, formData)
    if (next.ok) clear()
    return next
  }, {})

  if (ids.size === 0) return null

  return (
    <form action={action} className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
      {[...ids].map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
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
