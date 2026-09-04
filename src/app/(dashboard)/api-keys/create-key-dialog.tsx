'use client'

import { useActionState, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { createApiKeyAction } from './actions'

export function CreateKeyDialog() {
  const [open, setOpen] = useState(false)
  const [state, action, pending] = useActionState(createApiKeyAction, {})
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>Create API key</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create API key</DialogTitle>
          <DialogDescription>The key is shown once. Store it in your application&apos;s secrets.</DialogDescription>
        </DialogHeader>
        {state.token ? (
          <div className="space-y-3">
            <code className="block break-all rounded bg-muted p-3 text-sm select-all">{state.token}</code>
            <Button onClick={() => setOpen(false)} className="w-full">Done</Button>
          </div>
        ) : (
          <form action={action} className="space-y-4">
            <div className="space-y-1"><Label htmlFor="name">Name</Label><Input id="name" name="name" placeholder="Production backend" required /></div>
            {state.error && <p className="text-sm text-destructive">{state.error}</p>}
            <Button type="submit" disabled={pending} className="w-full">Create</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
