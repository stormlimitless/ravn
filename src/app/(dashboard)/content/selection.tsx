'use client'

import { useActionState, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { HiddenIds, useSelection } from '@/components/selection'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { deleteAssetsAction, moveAssetsAction, type FormState } from './actions'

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
        <HiddenIds />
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
              <HiddenIds />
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
