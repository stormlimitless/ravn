'use client'

import { useActionState, useState } from 'react'
import { Tag, Trash2, UserMinus } from 'lucide-react'
import { toast } from 'sonner'
import { HiddenIds, useSelection } from '@/components/selection'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { deleteContactsAction, tagContactsAction, unsubscribeContactsAction, type FormState } from './actions'

export function BulkContactToolbar() {
  const { ids, clear } = useSelection()
  const [confirming, setConfirming] = useState(false)
  const clearing = (run: (prev: FormState, formData: FormData) => Promise<FormState>, done: (count: number, formData: FormData) => string, after?: () => void) =>
    async (prev: FormState, formData: FormData) => {
      const next = await run(prev, formData)
      if (next.ok) {
        toast.success(done(formData.getAll('ids').length, formData))
        clear()
        after?.()
      }
      return next
    }
  const contacts = (n: number) => (n === 1 ? '1 contact' : `${n} contacts`)
  const [tag, tagAction, tagging] = useActionState<FormState, FormData>(clearing(tagContactsAction, (n, f) => `Tagged ${contacts(n)} with “${String(f.get('tag')).trim()}”`), {})
  const [unsub, unsubAction, unsubscribing] = useActionState<FormState, FormData>(clearing(unsubscribeContactsAction, (n) => `Unsubscribed ${contacts(n)}`), {})
  const [remove, removeAction, removing] = useActionState<FormState, FormData>(clearing(deleteContactsAction, (n) => `Deleted ${contacts(n)}`, () => setConfirming(false)), {})

  if (ids.size === 0) return null

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
      <span className="text-sm tabular-nums">{ids.size} selected</span>
      <Button type="button" size="sm" variant="ghost" onClick={clear}>Deselect</Button>
      <form action={tagAction} className="ml-auto flex items-center gap-2">
        <HiddenIds />
        <Input name="tag" placeholder="Tag name" aria-label="Tag to add" className="h-8 w-36" maxLength={64} />
        <Button type="submit" size="sm" variant="outline" disabled={tagging}><Tag />Add tag</Button>
      </form>
      <form action={unsubAction}>
        <HiddenIds />
        <Button type="submit" size="sm" variant="outline" disabled={unsubscribing}><UserMinus />Unsubscribe</Button>
      </form>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogTrigger render={<Button size="sm" variant="outline" aria-label="Delete selected contacts" />}><Trash2 />Delete</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {ids.size === 1 ? 'this contact' : `these ${ids.size} contacts`}?</DialogTitle>
            <DialogDescription>
              Their events, list memberships and campaign recipients go with them. Messages already queued or sent are kept
              with the contact unlinked, so a scheduled send can still reach them. Unsubscribing instead keeps the record and
              stops future sends.
            </DialogDescription>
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
      {(tag.error || unsub.error) && <p className="w-full text-sm text-destructive">{tag.error ?? unsub.error}</p>}
    </div>
  )
}
