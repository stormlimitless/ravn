'use client'

import { useActionState, useState } from 'react'
import { Pencil, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { updateProfileAction, type FormState } from '../actions'

type Row = { id: number; key: string; value: string }

export function EditProfileDialog({ id, firstName, lastName, attributes }: { id: string; firstName: string; lastName: string; attributes: Record<string, unknown> }) {
  const [open, setOpen] = useState(false)
  const initialRows = () => Object.entries(attributes).map(([key, value], i) => ({ id: i, key, value: String(value) }))
  const [rows, setRows] = useState<Row[]>(initialRows)
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const result = await updateProfileAction(prev, formData)
    if (result.ok) {
      setOpen(false)
      toast.success('Profile saved')
    }
    return result
  }, {})

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setRows(initialRows())
        setOpen(next)
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}><Pencil /> Edit profile</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit profile</DialogTitle>
          <DialogDescription>Names and attributes are available as merge tags, like <code>{'{{contact.firstName}}'}</code>, and in segment filters.</DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label htmlFor="profile-first">First name</Label><Input id="profile-first" name="firstName" defaultValue={firstName} maxLength={100} /></div>
            <div className="space-y-1"><Label htmlFor="profile-last">Last name</Label><Input id="profile-last" name="lastName" defaultValue={lastName} maxLength={100} /></div>
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Attributes</legend>
            {rows.length === 0 && <p className="text-sm text-muted-foreground">No attributes yet.</p>}
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {rows.map((row, i) => (
                <div key={row.id} className="flex items-center gap-2">
                  <Input name="key" aria-label={`Attribute ${i + 1} name`} placeholder="plan" defaultValue={row.key} className="w-2/5 font-mono text-xs" />
                  <Input name="value" aria-label={`Attribute ${i + 1} value`} placeholder="pro" defaultValue={row.value} className="flex-1" />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove attribute ${i + 1}`} onClick={() => setRows((r) => r.filter((x) => x.id !== row.id))}><X /></Button>
                </div>
              ))}
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setRows((r) => [...r, { id: Math.max(-1, ...r.map((x) => x.id)) + 1, key: '', value: '' }])}><Plus /> Add attribute</Button>
          </fieldset>
          {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save profile'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
