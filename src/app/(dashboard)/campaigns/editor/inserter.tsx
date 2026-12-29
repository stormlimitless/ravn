'use client'

import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { blankBlock, type DesignBlock } from '@/lib/campaigns/design'
import { CONTENT_TILES } from './palette'
import { SECTIONS } from './sections'

type Item = { key: string; label: string; hint?: string; icon: React.ComponentType<{ className?: string }>; make: () => DesignBlock[] }

const ITEMS: Item[] = [
  ...CONTENT_TILES.map((t) => ({ key: `block:${t.type}`, label: t.label, icon: t.icon, make: () => [blankBlock(t.type)] })),
  ...SECTIONS.map((s) => ({ key: `section:${s.id}`, label: s.label, hint: s.description, icon: s.icon, make: s.make })),
]

export function matches(query: string, ...fields: Array<string | undefined>): boolean {
  const q = query.trim().toLowerCase()
  return !q || fields.some((f) => f?.toLowerCase().includes(q))
}

/** The "+" between two rows: insert right here instead of dragging from the side panel. */
export function Inserter({ onInsert }: { onInsert: (blocks: DesignBlock[]) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const shown = ITEMS.filter((i) => matches(query, i.label, i.hint))
  const pick = (item: Item) => {
    onInsert(item.make())
    setOpen(false)
    setQuery('')
  }
  return (
    <>
      <button
        type="button"
        aria-label="Insert here"
        onClick={(e) => {
          e.stopPropagation()
          setOpen(true)
        }}
        className={`absolute top-1/2 left-1/2 z-10 flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition-opacity hover:border-primary hover:text-primary focus-visible:opacity-100 ${open ? 'opacity-100' : 'opacity-0 group-hover/zone:opacity-100 pointer-coarse:opacity-100'}`}
      >
        <Plus className="size-3.5" />
      </button>
      {open && (
        <>
          <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-20 cursor-default" onClick={(e) => { e.stopPropagation(); setOpen(false) }} />
          <div
            role="dialog"
            aria-label="Insert a block"
            className="absolute top-1/2 left-1/2 z-30 mt-4 w-72 -translate-x-1/2 rounded-lg bg-popover p-1.5 text-sm shadow-lg ring-1 ring-foreground/10"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          >
            <div className="flex items-center gap-2 rounded-md border px-2">
              <Search className="size-3.5 text-muted-foreground" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && shown[0]) pick(shown[0])
                }}
                placeholder="Search blocks and sections"
                aria-label="Search blocks and sections"
                className="h-8 w-full bg-transparent text-sm outline-none"
              />
            </div>
            <ul className="mt-1 max-h-72 overflow-y-auto">
              {shown.length === 0 && <li className="px-2 py-3 text-center text-xs text-muted-foreground">Nothing matches.</li>}
              {shown.map((item) => (
                <li key={item.key}>
                  <button type="button" onClick={() => pick(item)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted">
                    <item.icon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block">{item.label}</span>
                      {item.hint && <span className="block truncate text-xs text-muted-foreground">{item.hint}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  )
}
