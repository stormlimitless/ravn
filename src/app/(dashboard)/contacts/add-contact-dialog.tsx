'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { createContactAction } from './actions'

/**
 * The action redirects to the new contact on success and back to /contacts?error=... otherwise,
 * so the dialog needs no state of its own — either outcome navigates and unmounts it.
 */
export function AddContactDialog({ lists }: { lists: Array<{ slug: string; name: string }> }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button />}>Add contacts</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a contact</DialogTitle>
          <DialogDescription>Adding someone who already exists updates their details instead of creating a duplicate.</DialogDescription>
        </DialogHeader>
        <form action={createContactAction} className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="contact-email">Email address</Label>
            <Input id="contact-email" name="email" type="email" required placeholder="you@example.com" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label htmlFor="contact-first">First name</Label><Input id="contact-first" name="firstName" /></div>
            <div className="space-y-1"><Label htmlFor="contact-last">Last name</Label><Input id="contact-last" name="lastName" /></div>
          </div>
          {lists.length > 0 && (
            <div className="space-y-1">
              <Label htmlFor="contact-list">Subscribe to list</Label>
              <Select name="list" defaultValue="">
                <SelectTrigger id="contact-list" className="w-full"><SelectValue placeholder="No list" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="">No list</SelectItem>
                  {lists.map((l) => <SelectItem key={l.slug} value={l.slug}>{l.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button type="submit" className="w-full">Add contact</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
