'use client'

import { useActionState, useState } from 'react'
import { FolderPlus, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { createFolderAction, deleteFolderAction, renameFolderAction, type FormState } from './actions'

export function CreateFolderDialog() {
  const [open, setOpen] = useState(false)
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const next = await createFolderAction(prev, formData)
    if (next.ok) setOpen(false)
    return next
  }, {})
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label="New folder" title="New folder" />}><FolderPlus /></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New folder</DialogTitle>
          <DialogDescription>Group related campaigns so the list stays navigable.</DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4">
          <div className="space-y-1"><Label htmlFor="folder-name">Name</Label><Input id="folder-name" name="name" placeholder="Monthly newsletter" required /></div>
          {state.error && <p className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending} className="w-full">Create folder</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function EditFolderDialog({ folder }: { folder: { id: string; name: string } }) {
  const [open, setOpen] = useState(false)
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const next = await renameFolderAction(prev, formData)
    if (next.ok) setOpen(false)
    return next
  }, {})
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" className="shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label={`Edit ${folder.name}`} />}><Pencil /></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit folder</DialogTitle>
          <DialogDescription>Renaming leaves the campaigns in this folder untouched.</DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4">
          <input type="hidden" name="id" value={folder.id} />
          <div className="space-y-1"><Label htmlFor={`folder-name-${folder.id}`}>Name</Label><Input id={`folder-name-${folder.id}`} name="name" defaultValue={folder.name} required /></div>
          {state.error && <p className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending} className="w-full">Save</Button>
        </form>
        <DialogFooter className="items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">Deleting the folder unfiles its campaigns. The campaigns themselves are kept.</p>
          <form action={deleteFolderAction}>
            <input type="hidden" name="id" value={folder.id} />
            <Button type="submit" variant="destructive" className="w-full sm:w-auto">Delete folder</Button>
          </form>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
