'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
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
      className="relative flex aspect-square cursor-grab flex-col items-center justify-center gap-1.5 rounded-lg border bg-background p-2 text-center text-xs font-medium transition-colors hover:border-primary/40 hover:bg-muted active:cursor-grabbing"
    >
      {badge && <span className="absolute top-1 right-1 rounded bg-muted px-1 text-[10px] text-muted-foreground">{badge}</span>}
      <Icon className="size-5 text-muted-foreground" />
      {label}
    </button>
  )
}

export function AddPanel(props: Props) {
  const [tipDismissed, setTipDismissed] = useState(false)

  return (
    <div className="space-y-4">
      {!tipDismissed && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          <p className="font-medium">Add content</p>
          <p className="mt-0.5 text-muted-foreground">Drag blocks to add content to your email.</p>
          <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setTipDismissed(true)}>Got it!</Button>
        </div>
      )}

      <Tabs defaultValue="content">
        <TabsList className="w-full">
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="layouts">Layouts</TabsTrigger>
        </TabsList>

        <TabsContent value="content" className="space-y-4 pt-3">
          <div className="grid grid-cols-3 gap-2">
            {CONTENT_TILES.map((tile) => (
              <Tile key={tile.type} {...props} label={tile.label} icon={tile.icon} make={() => blankBlock(tile.type)} />
            ))}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Not available in ravn</p>
            <div className="grid grid-cols-3 gap-2">
              {UNAVAILABLE_TILES.map((tile) => (
                <div key={tile.label} title={tile.reason} className="flex aspect-square cursor-not-allowed flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed bg-muted/40 p-2 text-center text-xs font-medium text-muted-foreground">
                  <tile.icon className="size-5" />
                  {tile.label}
                </div>
              ))}
            </div>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {UNAVAILABLE_TILES.map((tile) => (
                <li key={tile.label}>
                  <span className="font-medium">{tile.label}:</span> {tile.reason}
                </li>
              ))}
            </ul>
          </div>
        </TabsContent>

        <TabsContent value="layouts" className="space-y-4 pt-3">
          <div className="space-y-2">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Blank layouts</p>
            <div className="grid grid-cols-3 gap-2">
              {BLANK_LAYOUTS.map((tile) => (
                <Tile key={tile.id} {...props} label={tile.label} icon={tile.icon} badge={String(tile.count)} make={() => layoutBlock(tile.count, tile.ratio)} />
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Prebuilt layouts</p>
            <div className="grid grid-cols-3 gap-2">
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
