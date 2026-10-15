'use client'

import { createContext, useActionState, useContext, useMemo, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { deleteAssetsAction, moveAssetsAction, type FormState } from './actions'

type Selection = { ids: ReadonlySet<string>; toggle: (id: string) => void; setMany: (ids: string[], on: boolean) => void; clear: () => void }

const SelectionContext = createContext<Selection | null>(null)

function useSelection(): Selection {
  const ctx = useContext(SelectionContext)
  if (!ctx) throw new Error('Asset selection components must be rendered inside <AssetSelection>.')
  return ctx
}

// A client provider wrapping the server-rendered results, so the page stays a server component
// and only the checkboxes and the bulk toolbar ship to the browser.
export function AssetSelection({ children }: { children: React.ReactNode }) {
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

export function SelectAsset({ id, label }: { id: string; label: string }) {
  const { ids, toggle } = useSelection()
  return <Checkbox checked={ids.has(id)} onCheckedChange={() => toggle(id)} aria-label={`Select ${label}`} />
}

export function SelectAllAssets({ ids: pageIds }: { ids: string[] }) {
  const { ids, setMany } = useSelection()
  const all = pageIds.length > 0 && pageIds.every((id) => ids.has(id))
  return <Checkbox checked={all} onCheckedChange={(on) => setMany(pageIds, on)} aria-label="Select every file on this page" />
}

function HiddenIds({ ids }: { ids: ReadonlySet<string> }) {
  return <>{[...ids].map((id) => <input key={id} type="hidden" name="ids" value={id} />)}</>
}

export function BulkAssetToolbar({ folders }: { folders: Array<{ id: string; name: string }> }) {
  const { ids, clear } = useSelection()
  const [confirming, setConfirming] = useState(false)
  const [move, moveAction, moving] = useActionState<FormState, FormData>(async (prev, formData) => {
    const next = await moveAssetsAction(prev, formData)
    if (next.ok) clear()
    return next
  }, {})
  const [remove, removeAction, removing] = useActionState<FormState, FormData>(async (prev, formData) => {
    const next = await deleteAssetsAction(prev, formData)
    if (next.ok) { clear(); setConfirming(false) }
    return next
  }, {})

  if (ids.size === 0) return null

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
      <span className="text-sm tabular-nums">{ids.size} selected</span>
      <form action={moveAction} className="ml-auto flex items-center gap-2">
        <HiddenIds ids={ids} />
        <Select name="folderId" defaultValue="">
          <SelectTrigger size="sm" aria-label="Move to folder"><SelectValue placeholder="Unfiled" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="">Unfiled</SelectItem>
            {folders.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button type="submit" size="sm" disabled={moving}>Move</Button>
      </form>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogTrigger render={<Button size="sm" variant="destructive" />}><Trash2 />Delete</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {ids.size === 1 ? 'this file' : `these ${ids.size} files`}?</DialogTitle>
            <DialogDescription>The files and anything already pointing at their URLs are gone for good.</DialogDescription>
          </DialogHeader>
          {remove.error && <p className="text-sm text-destructive">{remove.error}</p>}
          <DialogFooter>
            <form action={removeAction}>
              <HiddenIds ids={ids} />
              <Button type="submit" variant="destructive" disabled={removing} className="w-full sm:w-auto">Delete</Button>
            </form>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Button type="button" size="sm" variant="ghost" onClick={clear}>Clear</Button>
      {move.error && <p className="w-full text-sm text-destructive">{move.error}</p>}
    </div>
  )
}
