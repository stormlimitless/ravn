'use client'

import { createContext, useContext, useMemo, useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'

type Selection = { ids: ReadonlySet<string>; rows: string[]; toggle: (id: string) => void; setMany: (ids: string[], on: boolean) => void; clear: () => void }

const SelectionContext = createContext<Selection | null>(null)

export function useSelection(): Selection {
  const ctx = useContext(SelectionContext)
  if (!ctx) throw new Error('Selection components must be rendered inside <SelectionProvider>.')
  return ctx
}

function Provider({ rows, children }: { rows: string[]; children: React.ReactNode }) {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set())
  const value = useMemo<Selection>(
    () => ({
      ids,
      rows,
      toggle: (id) => setIds((prev) => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next }),
      setMany: (list, on) => setIds((prev) => { const next = new Set(prev); for (const id of list) { if (on) next.add(id); else next.delete(id) } return next }),
      clear: () => setIds(new Set()),
    }),
    [ids, rows],
  )
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>
}

/**
 * A client provider wrapping a server-rendered list, so the page stays a server component and only
 * the checkboxes and the bulk toolbar ship to the browser.
 *
 * `rows` is the ids currently on screen, and it keys the state: paging or filtering is a soft
 * navigation that keeps this component mounted, so without the key a selection made on page one
 * would still be armed — and deletable — while page two is on screen.
 */
export function SelectionProvider({ rows, children }: { rows: string[]; children: React.ReactNode }) {
  return <Provider key={rows.join(',')} rows={rows}>{children}</Provider>
}

export function SelectRow({ id, label }: { id: string; label: string }) {
  const { ids, toggle } = useSelection()
  return <Checkbox checked={ids.has(id)} onCheckedChange={() => toggle(id)} aria-label={`Select ${label}`} />
}

/** `label` is the singular noun for a row, as in "Select every contact on this page". */
export function SelectAllRows({ label }: { label: string }) {
  const { ids, rows, setMany } = useSelection()
  const all = rows.length > 0 && rows.every((id) => ids.has(id))
  return <Checkbox checked={all} onCheckedChange={(on) => setMany(rows, on)} aria-label={`Select every ${label} on this page`} />
}

/** The selection as hidden fields, so a bulk form posts exactly what is ticked. */
export function HiddenIds() {
  const { ids } = useSelection()
  return <>{[...ids].map((id) => <input key={id} type="hidden" name="ids" value={id} />)}</>
}
