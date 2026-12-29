'use client'

import { useRouter } from 'next/navigation'
import { useSidebarCollapsed } from '@/components/sidebar'
import { useEffect, useMemo, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { CornerDownLeft, Search } from 'lucide-react'
import { searchAction, type SearchHit } from '@/app/(dashboard)/search-actions'
import { NAV_PAGES } from '@/components/nav'
import { cn } from '@/lib/utils'

const OPEN_EVENT = 'ravn:command-palette'

const ACTIONS = [
  { label: 'New email campaign', href: '/campaigns/new' },
  { label: 'Import contacts', href: '/contacts/import' },
  { label: 'New automation', href: '/automations/new' },
  { label: 'New segment', href: '/segments/new' },
  { label: 'New signup form', href: '/forms/new' },
  { label: 'New template', href: '/templates/new' },
]

type Item = { key: string; group: string; label: string; detail: string | null; href: string }

const matches = (q: string, ...fields: Array<string | null | undefined>) => fields.some((f) => f?.toLowerCase().includes(q))

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

/** ⌘K / Ctrl+K anywhere in the dashboard: jump to a page, start something, or find a record. */
export function CommandPalette() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [hits, setHits] = useState<{ query: string; results: SearchHit[] }>({ query: '', results: [] })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_EVENT, onOpen)
    }
  }, [])

  useEffect(() => {
    if (query.trim().length < 2) return
    let live = true
    const handle = setTimeout(() => {
      searchAction(query).then((results) => live && setHits({ query, results }), () => {})
    }, 150)
    return () => {
      live = false
      clearTimeout(handle)
    }
  }, [query])

  const items = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase()
    const actions = ACTIONS.filter((a) => !q || matches(q, a.label)).map((a) => ({ key: `a:${a.href}`, group: 'Actions', label: a.label, detail: null, href: a.href }))
    const pages = NAV_PAGES.filter((p) => !q || matches(q, p.label, p.group)).map((p) => ({ key: `p:${p.href}`, group: 'Pages', label: p.label, detail: p.group ?? null, href: p.href }))
    const found = hits.query === query ? hits.results.map((h) => ({ key: `s:${h.href}`, group: `${h.kind}s`, label: h.label, detail: h.detail, href: h.href })) : []
    // Instant local matches first, so records arriving from the server never move the highlighted row.
    return [...pages, ...actions, ...found]
  }, [query, hits])

  const close = () => {
    setOpen(false)
    setQuery('')
    setActive(0)
  }
  const go = (item: Item | undefined) => {
    if (!item) return
    close()
    router.push(item.href)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(items.length, 1)
      setActive(next)
      document.getElementById(`cmd-${next}`)?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      go(items[active])
    }
  }

  const searching = query.trim().length >= 2 && hits.query !== query

  return (
    <Dialog.Root open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/30 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup aria-label="Search and jump" className="fixed top-[12vh] left-1/2 z-50 flex max-h-[70vh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 flex-col overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-2xl ring-1 ring-foreground/10 outline-none">
          <div className="flex items-center gap-2 border-b px-4">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={onKeyDown}
              placeholder="Search campaigns, contacts, templates or jump to a page"
              aria-label="Search"
              aria-controls="cmd-list"
              aria-activedescendant={items[active] ? `cmd-${active}` : undefined}
              className="h-12 w-full bg-transparent text-sm outline-none"
            />
            {searching && <span className="text-xs text-muted-foreground">Searching…</span>}
          </div>
          <ul id="cmd-list" role="listbox" aria-label="Results" className="overflow-y-auto p-1.5">
            {items.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted-foreground">{searching ? 'Searching…' : 'Nothing matches.'}</li>}
            {items.map((item, i) => (
              <li key={item.key} role="presentation">
                {(i === 0 || items[i - 1].group !== item.group) && <p className="px-2.5 pt-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{item.group}</p>}
                <button
                  id={`cmd-${i}`}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(item)}
                  className={cn('flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left text-sm', i === active && 'bg-muted')}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {item.label}
                    {item.detail && <span className="ml-2 text-xs text-muted-foreground">{item.detail}</span>}
                  </span>
                  {i === active && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />}
                </button>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function SearchButton() {
  const collapsed = useSidebarCollapsed()
  if (collapsed) {
    return (
      <button type="button" onClick={openCommandPalette} aria-label="Search" title="Search (⌘K)" className="flex size-9 items-center justify-center rounded-md border bg-muted/40 text-muted-foreground hover:bg-muted">
        <Search className="size-4" />
      </button>
    )
  }
  return (
    <button type="button" onClick={openCommandPalette} className="flex w-full items-center gap-2 rounded-md border bg-muted/40 px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted">
      <Search className="size-4 shrink-0" />
      <span className="flex-1 text-left">Search</span>
      <kbd className="rounded border bg-background px-1.5 font-sans text-[10px]">⌘K</kbd>
    </button>
  )
}
