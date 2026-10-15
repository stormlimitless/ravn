'use client'

import { createContext, useContext, useMemo, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { deleteTemplatesAction } from './actions'

type Selection = { slugs: ReadonlySet<string>; toggle: (slug: string) => void; setMany: (slugs: string[], on: boolean) => void; clear: () => void }

const SelectionContext = createContext<Selection | null>(null)

function useSelection(): Selection {
  const ctx = useContext(SelectionContext)
  if (!ctx) throw new Error('Template selection components must be rendered inside <TemplateSelection>.')
  return ctx
}

/** A client provider around the server-rendered rows, so only the checkboxes ship to the browser. */
export function TemplateSelection({ children }: { children: React.ReactNode }) {
  const [slugs, setSlugs] = useState<ReadonlySet<string>>(() => new Set())
  const value = useMemo<Selection>(
    () => ({
      slugs,
      toggle: (slug) => setSlugs((prev) => { const next = new Set(prev); if (!next.delete(slug)) next.add(slug); return next }),
      setMany: (list, on) => setSlugs((prev) => { const next = new Set(prev); for (const slug of list) { if (on) next.add(slug); else next.delete(slug) } return next }),
      clear: () => setSlugs(new Set()),
    }),
    [slugs],
  )
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>
}

export function SelectTemplate({ slug, label }: { slug: string; label: string }) {
  const { slugs, toggle } = useSelection()
  return <Checkbox checked={slugs.has(slug)} onCheckedChange={() => toggle(slug)} aria-label={`Select ${label}`} />
}

export function SelectAllTemplates({ slugs: pageSlugs }: { slugs: string[] }) {
  const { slugs, setMany } = useSelection()
  const all = pageSlugs.length > 0 && pageSlugs.every((s) => slugs.has(s))
  return <Checkbox checked={all} onCheckedChange={(on) => setMany(pageSlugs, on)} aria-label="Select every template on this page" />
}

export function BulkTemplateToolbar({ back }: { back: string }) {
  const { slugs } = useSelection()
  if (slugs.size === 0) return null
  return (
    <form action={deleteTemplatesAction} className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
      {[...slugs].map((slug) => <input key={slug} type="hidden" name="slugs" value={slug} />)}
      <input type="hidden" name="back" value={back} />
      <span className="text-sm tabular-nums">{slugs.size} selected</span>
      <Button type="submit" size="sm" variant="destructive" className="ml-auto"><Trash2 />Delete</Button>
    </form>
  )
}
