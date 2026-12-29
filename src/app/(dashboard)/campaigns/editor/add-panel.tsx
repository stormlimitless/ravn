'use client'

import { useState } from 'react'
import { GripVertical, Search } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { blankBlock, layoutBlock, prebuiltLayout, type DesignBlock } from '@/lib/campaigns/design'
import type { DragPayload } from './canvas'
import { matches } from './inserter'
import { BLANK_LAYOUTS, CONTENT_TILES, PREBUILT_LAYOUTS, UNAVAILABLE_TILES } from './palette'
import { SECTIONS, type Section } from './sections'

type Props = {
  onDragStart: (payload: DragPayload) => void
  onDragEnd: () => void
  /** Clicking a tile appends to the end — the keyboard-reachable equivalent of dragging it in. */
  onAppend: (block: DesignBlock) => void
  onAppendMany: (blocks: DesignBlock[]) => void
}

function SectionCard({ section, ...props }: Props & { section: Section }) {
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', section.label)
        e.dataTransfer.effectAllowed = 'copy'
        props.onDragStart({ kind: 'section', blocks: section.make() })
      }}
      onDragEnd={props.onDragEnd}
      onClick={() => props.onAppendMany(section.make())}
      className="group flex w-full cursor-grab items-center gap-3 rounded-md border bg-background p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-muted active:cursor-grabbing"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground group-hover:bg-background"><section.icon className="size-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{section.label}</span>
        <span className="block truncate text-xs text-muted-foreground">{section.description}</span>
      </span>
      <GripVertical className="size-3.5 shrink-0 text-muted-foreground/50 group-hover:text-muted-foreground" aria-hidden />
    </button>
  )
}

function Tile({ label, icon: Icon, badge, make, ...props }: Props & { label: string; icon: React.ComponentType<{ className?: string }>; badge?: string; make: () => DesignBlock }) {
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', label)
        e.dataTransfer.effectAllowed = 'copy'
        props.onDragStart({ kind: 'new', block: make() })
      }}
      onDragEnd={props.onDragEnd}
      onClick={() => props.onAppend(make())}
      className="group flex cursor-grab items-center gap-2 rounded-md border bg-background px-2.5 py-2 text-left text-sm font-medium transition-colors hover:border-primary/40 hover:bg-muted active:cursor-grabbing"
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge && <span className="rounded bg-muted px-1 text-[10px] text-muted-foreground">{badge}</span>}
      <GripVertical className="size-3.5 shrink-0 text-muted-foreground/50 group-hover:text-muted-foreground" aria-hidden />
    </button>
  )
}

export function AddPanel(props: Props) {
  const [query, setQuery] = useState('')
  const tiles = CONTENT_TILES.filter((t) => matches(query, t.label))
  const sections = SECTIONS.filter((s) => matches(query, s.label, s.description))

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-md border px-2">
        <Search className="size-3.5 text-muted-foreground" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search blocks and sections" aria-label="Search blocks and sections" className="h-8 w-full bg-transparent text-sm outline-none" />
      </div>
      {query.trim() ? (
        <div className="space-y-3">
          {tiles.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5">
              {tiles.map((tile) => <Tile key={tile.type} {...props} label={tile.label} icon={tile.icon} make={() => blankBlock(tile.type)} />)}
            </div>
          )}
          {sections.length > 0 && <div className="space-y-1.5">{sections.map((s) => <SectionCard key={s.id} {...props} section={s} />)}</div>}
          {tiles.length + sections.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">Nothing matches.</p>}
        </div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            <span className="pointer-coarse:hidden">Drag into the email, click to add at the end, or use the + between blocks.</span>
            <span className="hidden pointer-coarse:inline">Tap to add at the end, or tap a + between blocks to add it there.</span>
          </p>
          <Tabs defaultValue="content">
            <TabsList className="w-full">
              <TabsTrigger value="content">Blocks</TabsTrigger>
              <TabsTrigger value="sections">Sections</TabsTrigger>
              <TabsTrigger value="layouts">Layouts</TabsTrigger>
            </TabsList>

            <TabsContent value="content" className="space-y-4 pt-3">
              <div className="grid grid-cols-2 gap-1.5">
                {CONTENT_TILES.map((tile) => (
                  <Tile key={tile.type} {...props} label={tile.label} icon={tile.icon} make={() => blankBlock(tile.type)} />
                ))}
              </div>
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none">Blocks ravn does not offer</summary>
                <ul className="mt-2 space-y-1">
                  {UNAVAILABLE_TILES.map((tile) => (
                    <li key={tile.label}>
                      <span className="font-medium">{tile.label}:</span> {tile.reason}
                    </li>
                  ))}
                </ul>
              </details>
            </TabsContent>

            <TabsContent value="sections" className="space-y-1.5 pt-3">
              {SECTIONS.map((s) => <SectionCard key={s.id} {...props} section={s} />)}
            </TabsContent>

            <TabsContent value="layouts" className="space-y-4 pt-3">
              <div className="space-y-2">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Blank layouts</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {BLANK_LAYOUTS.map((tile) => (
                    <Tile key={tile.id} {...props} label={tile.label} icon={tile.icon} badge={String(tile.count)} make={() => layoutBlock(tile.count, tile.ratio)} />
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Prebuilt layouts</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {PREBUILT_LAYOUTS.map((tile) => (
                    <Tile key={tile.id} {...props} label={tile.label} icon={tile.icon} make={() => prebuiltLayout(tile.id)} />
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">Columns stack on narrow screens, and dividers and spacers stay full-width — both come from the shared email layout.</p>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  )
}
