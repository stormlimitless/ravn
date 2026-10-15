'use client'

import { Fragment, useState } from 'react'
import { AlignLeft, ArrowDown, ArrowUp, GripVertical, Image as ImageIcon, type LucideIcon, Minus, MousePointerClick, MoveVertical, Trash2, Type } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { BLOCK_LABELS, blankBlock, type Block, type BlockType } from '@/lib/campaigns/blocks'

/**
 * The compact builder the new-campaign wizard uses, before a draft exists to autosave against.
 * It speaks the legacy `Block[]` shape on purpose — the wizard saves plain html — but it shares the
 * drag-to-insert, drag-to-reorder behaviour of the full design editor, which a draft opens into.
 */

const BLOCK_ICONS: Record<BlockType, LucideIcon> = {
  heading: Type,
  paragraph: AlignLeft,
  image: ImageIcon,
  button: MousePointerClick,
  divider: Minus,
  spacer: MoveVertical,
}

const PALETTE: BlockType[] = ['heading', 'paragraph', 'image', 'button', 'divider', 'spacer']

type Drag = { kind: 'new'; block: Block } | { kind: 'move'; id: string }

function DropZone({ index, active, dragging, onOver, onLeave, onDrop }: { index: number; active: boolean; dragging: boolean; onOver: (index: number) => void; onLeave: () => void; onDrop: (index: number) => void }) {
  const accept = (e: React.DragEvent) => {
    if (!dragging) return
    e.preventDefault()
    onOver(index)
  }
  return (
    <div
      aria-hidden
      className="h-3"
      onDragEnter={accept}
      onDragOver={accept}
      onDragLeave={onLeave}
      onDrop={(e) => {
        if (!dragging) return
        e.preventDefault()
        onDrop(index)
      }}
    >
      <div className={`mx-auto h-0.5 rounded-full transition-colors ${active ? 'w-full bg-primary' : dragging ? 'w-11/12 bg-primary/20' : 'bg-transparent'}`} />
    </div>
  )
}

export function BlockBuilder({ value, onChange }: { value: Block[]; onChange: (blocks: Block[]) => void }) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const [over, setOver] = useState<number | null>(null)

  const update = (id: string, patch: Partial<Block>) => onChange(value.map((b) => (b.id === id ? ({ ...b, ...patch } as Block) : b)))
  const remove = (id: string) => onChange(value.filter((b) => b.id !== id))

  const insertAt = (block: Block, index: number) => {
    const next = [...value]
    next.splice(Math.min(Math.max(index, 0), next.length), 0, block)
    onChange(next)
  }

  const moveTo = (id: string, index: number) => {
    const from = value.findIndex((b) => b.id === id)
    if (from === -1) return
    const next = [...value]
    const [item] = next.splice(from, 1)
    next.splice(from < index ? index - 1 : index, 0, item)
    onChange(next)
  }

  const nudge = (index: number, delta: -1 | 1) => {
    const to = index + delta
    if (to < 0 || to >= value.length) return
    const next = [...value]
    const [item] = next.splice(index, 1)
    next.splice(to, 0, item)
    onChange(next)
  }

  const endDrag = () => {
    setDrag(null)
    setOver(null)
  }

  const drop = (index: number) => {
    if (drag?.kind === 'new') insertAt(drag.block, index)
    else if (drag?.kind === 'move') moveTo(drag.id, index)
    endDrag()
  }

  const zone = (index: number) => <DropZone index={index} active={over === index} dragging={drag !== null} onOver={setOver} onLeave={() => setOver(null)} onDrop={drop} />

  return (
    <div className="space-y-3" onDragEnd={endDrag}>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {PALETTE.map((type) => {
          const Icon = BLOCK_ICONS[type]
          return (
            <button
              key={type}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', type)
                e.dataTransfer.effectAllowed = 'copy'
                setDrag({ kind: 'new', block: blankBlock(type) })
              }}
              onClick={() => insertAt(blankBlock(type), value.length)}
              className="flex cursor-grab flex-col items-center gap-1 rounded-lg border bg-background px-2 py-2.5 text-xs font-medium hover:border-primary/40 hover:bg-muted active:cursor-grabbing"
            >
              <Icon className="size-4 text-muted-foreground" />
              {BLOCK_LABELS[type]}
            </button>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">Drag a block in, or click to add it at the end. Drag a card to reorder.</p>

      <div>
        {zone(0)}
        {value.length === 0 && <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">No blocks yet. Add one above to start building your email.</p>}
        {value.map((block, i) => {
          const Icon = BLOCK_ICONS[block.type]
          return (
            <Fragment key={block.id}>
              <div
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', block.id)
                  e.dataTransfer.effectAllowed = 'move'
                  setDrag({ kind: 'move', id: block.id })
                }}
                className="rounded-lg border bg-background"
              >
                <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
                  <span className="flex items-center gap-2 text-sm font-medium"><GripVertical className="size-4 cursor-grab text-muted-foreground" /><Icon className="size-4" /> {BLOCK_LABELS[block.type]}</span>
                  <div className="flex gap-1">
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="Move up" onClick={() => nudge(i, -1)} disabled={i === 0}><ArrowUp /></Button>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="Move down" onClick={() => nudge(i, 1)} disabled={i === value.length - 1}><ArrowDown /></Button>
                    <Button type="button" size="icon-sm" variant="ghost" className="text-destructive" aria-label="Remove block" onClick={() => remove(block.id)}><Trash2 /></Button>
                  </div>
                </div>
                <div className="space-y-2 p-3">
                  {block.type === 'heading' && (
                    <div className="flex gap-2">
                      <div className="flex-1 space-y-1"><Label htmlFor={`${block.id}-text`}>Text</Label><Input id={`${block.id}-text`} value={block.text} onChange={(e) => update(block.id, { text: e.target.value })} /></div>
                      <div className="space-y-1">
                        <Label htmlFor={`${block.id}-size`}>Size</Label>
                        <Select value={String(block.level)} onValueChange={(v) => update(block.id, { level: Number(v) as 1 | 2 | 3 })} items={{ '1': 'Large', '2': 'Medium', '3': 'Small' }}>
                          <SelectTrigger id={`${block.id}-size`}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="1">Large</SelectItem>
                            <SelectItem value="2">Medium</SelectItem>
                            <SelectItem value="3">Small</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}
                  {block.type === 'paragraph' && (
                    <div className="space-y-1"><Label htmlFor={`${block.id}-text`}>Text</Label><Textarea id={`${block.id}-text`} rows={3} value={block.text} onChange={(e) => update(block.id, { text: e.target.value })} /></div>
                  )}
                  {block.type === 'image' && (
                    <>
                      <div className="space-y-1"><Label htmlFor={`${block.id}-src`}>Image URL</Label><Input id={`${block.id}-src`} value={block.src} onChange={(e) => update(block.id, { src: e.target.value })} placeholder="https://…" /></div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1"><Label htmlFor={`${block.id}-alt`}>Alt text</Label><Input id={`${block.id}-alt`} value={block.alt} onChange={(e) => update(block.id, { alt: e.target.value })} /></div>
                        <div className="space-y-1"><Label htmlFor={`${block.id}-href`}>Link (optional)</Label><Input id={`${block.id}-href`} value={block.href} onChange={(e) => update(block.id, { href: e.target.value })} placeholder="https://…" /></div>
                      </div>
                    </>
                  )}
                  {block.type === 'button' && (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1"><Label htmlFor={`${block.id}-label`}>Button text</Label><Input id={`${block.id}-label`} value={block.label} onChange={(e) => update(block.id, { label: e.target.value })} /></div>
                      <div className="space-y-1"><Label htmlFor={`${block.id}-href`}>Link URL</Label><Input id={`${block.id}-href`} value={block.href} onChange={(e) => update(block.id, { href: e.target.value })} placeholder="https://…" /></div>
                    </div>
                  )}
                  {block.type === 'divider' && <p className="text-sm text-muted-foreground">A horizontal line.</p>}
                  {block.type === 'spacer' && (
                    <div className="w-32 space-y-1"><Label htmlFor={`${block.id}-height`}>Height (px)</Label><Input id={`${block.id}-height`} type="number" min={4} max={200} value={block.height} onChange={(e) => update(block.id, { height: Number(e.target.value) || 0 })} /></div>
                  )}
                </div>
              </div>
              {zone(i + 1)}
            </Fragment>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">Save the draft to open it in the full design editor, with layouts, styles and autosave.</p>
    </div>
  )
}
