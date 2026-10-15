'use client'

import { AlignLeft, ArrowDown, ArrowUp, Image as ImageIcon, type LucideIcon, Minus, MousePointerClick, MoveVertical, Trash2, Type } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { BLOCK_LABELS, blankBlock, type Block, type BlockType } from '@/lib/campaigns/blocks'

const BLOCK_ICONS: Record<BlockType, LucideIcon> = {
  heading: Type,
  paragraph: AlignLeft,
  image: ImageIcon,
  button: MousePointerClick,
  divider: Minus,
  spacer: MoveVertical,
}

const PALETTE: BlockType[] = ['heading', 'paragraph', 'image', 'button', 'divider', 'spacer']

export function BlockBuilder({ value, onChange }: { value: Block[]; onChange: (blocks: Block[]) => void }) {
  const add = (type: BlockType) => onChange([...value, blankBlock(type)])
  const update = (id: string, patch: Partial<Block>) => onChange(value.map((b) => (b.id === id ? ({ ...b, ...patch } as Block) : b)))
  const remove = (id: string) => onChange(value.filter((b) => b.id !== id))
  const move = (index: number, delta: number) => {
    const to = index + delta
    if (to < 0 || to >= value.length) return
    const next = [...value]
    const [item] = next.splice(index, 1)
    next.splice(to, 0, item)
    onChange(next)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {PALETTE.map((type) => {
          const Icon = BLOCK_ICONS[type]
          return (
            <Button key={type} type="button" variant="outline" size="sm" onClick={() => add(type)}>
              <Icon /> {BLOCK_LABELS[type]}
            </Button>
          )
        })}
      </div>

      {value.length === 0 ? (
        <EmptyState title="No blocks yet. Add one above to start building your email." />
      ) : (
        <div className="space-y-3">
          {value.map((block, i) => {
            const Icon = BLOCK_ICONS[block.type]
            return (
              <Card key={block.id}>
                <CardHeader className="flex-row items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2"><Icon className="size-4" /> {BLOCK_LABELS[block.type]}</CardTitle>
                  <div className="flex gap-1">
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="Move up" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp /></Button>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="Move down" onClick={() => move(i, 1)} disabled={i === value.length - 1}><ArrowDown /></Button>
                    <Button type="button" size="icon-sm" variant="ghost" className="text-destructive" aria-label="Remove block" onClick={() => remove(block.id)}><Trash2 /></Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  {block.type === 'heading' && (
                    <div className="flex gap-2">
                      <div className="flex-1 space-y-1"><Label htmlFor={`${block.id}-text`}>Text</Label><Input id={`${block.id}-text`} value={block.text} onChange={(e) => update(block.id, { text: e.target.value })} /></div>
                      <div className="space-y-1">
                        <Label htmlFor={`${block.id}-size`}>Size</Label>
                        <Select value={String(block.level)} onValueChange={(v) => update(block.id, { level: Number(v) as 1 | 2 | 3 })}>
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
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
