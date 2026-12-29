'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { addLogoAction, type FormState } from './actions'

export type LogoCandidate = { id: string; name: string }

/** Picks a logo out of files already uploaded in the content studio; uploading stays over there. */
export function LogoPicker({ candidates, label = 'Add a logo' }: { candidates: LogoCandidate[]; label?: string }) {
  const [open, setOpen] = useState(false)
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const next = await addLogoAction(prev, formData)
    if (next.ok) setOpen(false)
    return next
  }, {})
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}><ImagePlus /> {label}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a logo</DialogTitle>
          <DialogDescription>Choose one of your images. Upload new files in the content studio first.</DialogDescription>
        </DialogHeader>
        {candidates.length === 0 ? (
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>Every image you have uploaded is already in the kit, or you have not uploaded one yet.</p>
            <Link href="/content" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Open content studio</Link>
          </div>
        ) : (
          <form action={action} className="space-y-3">
            {/* One form, one submit button per image: the clicked button supplies `id`. */}
            <div className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto">
              {candidates.map((asset) => (
                <Button
                  key={asset.id}
                  type="submit"
                  name="id"
                  value={asset.id}
                  variant="outline"
                  disabled={pending}
                  title={asset.name}
                  className="h-auto flex-col items-stretch gap-1 overflow-hidden p-1.5"
                >
                  <span className="flex h-20 items-center justify-center rounded bg-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element -- asset bytes stream from an org-scoped API route at an unknown intrinsic size, so next/image has nothing to optimize against */}
                    <img src={`/api/assets/${asset.id}`} alt={asset.name} className="max-h-full max-w-full object-contain" />
                  </span>
                  <span className="truncate text-xs font-normal">{asset.name}</span>
                </Button>
              ))}
            </div>
            {state.error && <p className="text-sm text-destructive">{state.error}</p>}
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
