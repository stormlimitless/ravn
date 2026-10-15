'use client'

import { useActionState, useState } from 'react'
import { FolderCog, FolderPlus, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import { createAssetFolderAction, deleteAssetFolderAction, renameAssetAction, type FormState } from './actions'

export function RenameAssetDialog({ asset }: { asset: { id: string; name: string } }) {
  const [open, setOpen] = useState(false)
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const next = await renameAssetAction(prev, formData)
    if (next.ok) setOpen(false)
    return next
  }, {})
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" className="shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label={`Rename ${asset.name}`} title="Rename" />}><Pencil /></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename file</DialogTitle>
          <DialogDescription>The file keeps its URL — only the name shown in the studio changes.</DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4">
          <input type="hidden" name="id" value={asset.id} />
          <div className="space-y-1">
            <Label htmlFor={`asset-name-${asset.id}`}>Name</Label>
            <Input id={`asset-name-${asset.id}`} name="name" defaultValue={asset.name} required />
          </div>
          {state.error && <p className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending} className="w-full">Save</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ManageFoldersDialog({ folders }: { folders: Array<{ id: string; name: string; assetCount: number }> }) {
  const [open, setOpen] = useState(false)
  const [state, action, pending] = useActionState<FormState, FormData>(createAssetFolderAction, {})
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="icon-sm" className="rounded-full" aria-label="Manage folders" title="Manage folders" />}><FolderCog /></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Folders</DialogTitle>
          <DialogDescription>Deleting a folder unfiles the files inside it. The files themselves are kept.</DialogDescription>
        </DialogHeader>
        <form action={action} className="flex items-end gap-2">
          <div className="flex-1 space-y-1">
            <Label htmlFor="asset-folder-name">New folder</Label>
            <Input id="asset-folder-name" name="name" placeholder="Product shots" required />
          </div>
          <Button type="submit" disabled={pending}><FolderPlus />Create</Button>
        </form>
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {folders.length > 0 && <Separator />}
        <div className="flex flex-col gap-1">
          {folders.map((f) => (
            <div key={f.id} className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{f.assetCount}</span>
              <form action={deleteAssetFolderAction}>
                <input type="hidden" name="id" value={f.id} />
                <Button type="submit" size="sm" variant="ghost" className="text-destructive">Delete</Button>
              </form>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
