'use client'

import { GripVertical } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { blankBlock, layoutBlock, prebuiltLayout, type DesignBlock } from '@/lib/campaigns/design'
import type { DragPayload } from './canvas'
import { BLANK_LAYOUTS, CONTENT_TILES, PREBUILT_LAYOUTS, UNAVAILABLE_TILES } from './palette'

type Props = {
  onDragStart: (payload: DragPayload) => void
  onDragEnd: () => void
  /** Clicking a tile appends to the end — the keyboard-reachable equivalent of dragging it in. */
  onAppend: (block: DesignBlock) => void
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
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">Drag a block into the email, or click it to add it at the end.</p>

      <Tabs defaultValue="content">
        <TabsList className="w-full">
          <TabsTrigger value="content">Content</TabsTrigger>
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
    </div>
  )
}
