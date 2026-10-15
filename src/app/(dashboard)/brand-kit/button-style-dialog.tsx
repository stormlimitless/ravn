'use client'

import { useActionState, useId, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ButtonStyle } from '@/lib/brand/brand-kit'
import { saveButtonStyleAction, type FormState } from './actions'
import { ColorField } from './color-field'

const BLANK: ButtonStyle = { name: '', backgroundColor: '#241f6d', textColor: '#ffffff', borderRadius: 8, borderWidth: 0, borderColor: '#241f6d' }

/** Omit `style` for the "new style" trigger; pass one with its index to edit in place. */
export function ButtonStyleDialog({ index = -1, style }: { index?: number; style?: ButtonStyle }) {
  const uid = useId()
  const [open, setOpen] = useState(false)
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const next = await saveButtonStyleAction(prev, formData)
    if (next.ok) setOpen(false)
    return next
  }, {})
  const value = style ?? BLANK
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {style ? (
        <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Edit ${style.name}`} title="Edit style" />}><Pencil /></DialogTrigger>
      ) : (
        <DialogTrigger render={<Button variant="outline" size="sm" />}><Plus /> New button style</DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{style ? 'Edit button style' : 'New button style'}</DialogTitle>
          <DialogDescription>Campaigns and signup forms reuse these values, so an edit here follows everywhere.</DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4">
          <input type="hidden" name="index" value={index} />
          <div className="space-y-1">
            <Label htmlFor={`${uid}-name`}>Name</Label>
            <Input id={`${uid}-name`} name="name" defaultValue={value.name} placeholder="Primary call to action" required />
          </div>
          <div className="flex flex-wrap gap-3">
            <ColorField name="backgroundColor" label="Background" defaultValue={value.backgroundColor} />
            <ColorField name="textColor" label="Text" defaultValue={value.textColor} />
            <ColorField name="borderColor" label="Border" defaultValue={value.borderColor} />
          </div>
          <div className="flex gap-3">
            <div className="space-y-1">
              <Label htmlFor={`${uid}-radius`}>Corner radius (px)</Label>
              <Input id={`${uid}-radius`} name="borderRadius" type="number" min={0} max={64} defaultValue={value.borderRadius} className="w-28" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${uid}-width`}>Border width (px)</Label>
              <Input id={`${uid}-width`} name="borderWidth" type="number" min={0} max={16} defaultValue={value.borderWidth} className="w-28" required />
            </div>
          </div>
          {state.error && <p className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending} className="w-full">{style ? 'Save style' : 'Add style'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
