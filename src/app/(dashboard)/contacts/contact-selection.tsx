'use client'

import { createContext, useActionState, useContext, useMemo, useState } from 'react'
import { Tag, Trash2, UserMinus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { bulkContactsAction, type FormState } from './actions'

type Selection = { ids: ReadonlySet<string>; toggle: (id: string) => void; setMany: (ids: string[], on: boolean) => void; clear: () => void }

const SelectionContext = createContext<Selection | null>(null)

function useSelection(): Selection {
  const ctx = useContext(SelectionContext)
  if (!ctx) throw new Error('Contact selection components must be rendered inside <ContactSelection>.')
  return ctx
}

// A client provider wrapping the server-rendered table, so the page stays a server component and
// only the checkboxes and the toolbar ship to the browser.
export function ContactSelection({ children }: { children: React.ReactNode }) {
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

export function SelectContact({ id, label }: { id: string; label: string }) {
  const { ids, toggle } = useSelection()
  return <Checkbox checked={ids.has(id)} onCheckedChange={() => toggle(id)} aria-label={`Select ${label}`} />
}

export function SelectAllContacts({ ids: pageIds }: { ids: string[] }) {
  const { ids, setMany } = useSelection()
  const all = pageIds.length > 0 && pageIds.every((id) => ids.has(id))
  return <Checkbox checked={all} onCheckedChange={(on) => setMany(pageIds, on)} aria-label="Select every contact on this page" />
}

const FORM_ID = 'bulk-contacts'

export function BulkContactToolbar() {
  const { ids, clear } = useSelection()
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const next = await bulkContactsAction(prev, formData)
    if (next.ok) clear()
    return next
  }, {})

  if (ids.size === 0) return null

  return (
    <div className="mb-3 rounded-lg border bg-muted/40 px-3 py-2">
      <form id={FORM_ID} action={action} className="flex flex-wrap items-center gap-2">
        {[...ids].map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
        <span className="text-sm tabular-nums">{ids.size} selected</span>
        <Button type="button" size="sm" variant="ghost" onClick={clear}>Deselect</Button>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <Input name="tag" placeholder="Tag name" aria-label="Tag to add" className="h-8 w-36" maxLength={64} />
          <Button type="submit" name="intent" value="tag" size="sm" variant="outline" disabled={pending}><Tag />Add tag</Button>
          <Button type="submit" name="intent" value="unsubscribe" size="sm" variant="outline" disabled={pending}><UserMinus />Unsubscribe</Button>
          <Dialog>
            <DialogTrigger render={<Button type="button" size="sm" variant="outline" disabled={pending} />}><Trash2 />Delete</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete {ids.size} {ids.size === 1 ? 'contact' : 'contacts'}?</DialogTitle>
                <DialogDescription>
                  Their messages, events and list memberships go with them. Unsubscribing instead keeps the record and the suppression.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
                {/* Outside the form, so `form` associates it by id — that keeps one action and one set of hidden ids. */}
                <Button type="submit" form={FORM_ID} name="intent" value="delete" variant="destructive" disabled={pending}>Delete</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </span>
      </form>
      {state.error && <p className="mt-2 text-sm text-destructive">{state.error}</p>}
    </div>
  )
}
