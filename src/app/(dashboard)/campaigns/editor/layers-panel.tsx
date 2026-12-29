'use client'

import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { BLOCK_LABELS, type CampaignDesign, type ColumnLeaf, type DesignBlock } from '@/lib/campaigns/design'
import { CONTENT_TILES } from './palette'

const ICONS = Object.fromEntries(CONTENT_TILES.map((t) => [t.type, t.icon]))

function summary(block: DesignBlock | ColumnLeaf): string {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
      return (block.html ? block.html.replace(/<[^>]*>/g, ' ') : block.text).replace(/\s+/g, ' ').trim()
    case 'button':
    case 'survey':
      return block.label
    case 'image':
    case 'logo':
      return block.alt || (block.src || block.assetId ? '' : 'No image yet')
    case 'video':
      return block.title
    case 'spacer':
      return `${block.height}px`
    case 'columns':
      return `${block.columns.length} columns`
    default:
      return ''
  }
}

type Props = {
  design: CampaignDesign
  selectedId: string | null
  onSelect: (id: string) => void
  onNudge: (id: string, delta: -1 | 1) => void
  onRemove: (id: string) => void
}

function Row({ block, depth, selected, first, last, ...h }: Omit<Props, 'design' | 'selectedId'> & { block: DesignBlock | ColumnLeaf; depth: number; selected: boolean; first: boolean; last: boolean }) {
  const Icon = ICONS[block.type]
  const text = summary(block)
  const btn = 'flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-30 [&_svg]:size-3.5'
  return (
    <li className={`group flex items-center gap-1 rounded-md pr-1 ${selected ? 'bg-primary/10' : 'hover:bg-muted'}`} style={{ paddingLeft: 6 + depth * 16 }}>
      <button type="button" onClick={() => h.onSelect(block.id)} aria-current={selected || undefined} className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-sm">
        {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}
        <span className="shrink-0 font-medium">{BLOCK_LABELS[block.type]}</span>
        {text && <span className="truncate text-xs text-muted-foreground">{text}</span>}
      </button>
      <span className="flex opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
        <button type="button" className={btn} aria-label={`Move ${BLOCK_LABELS[block.type]} up`} disabled={first} onClick={() => h.onNudge(block.id, -1)}><ArrowUp /></button>
        <button type="button" className={btn} aria-label={`Move ${BLOCK_LABELS[block.type]} down`} disabled={last} onClick={() => h.onNudge(block.id, 1)}><ArrowDown /></button>
        <button type="button" className={`${btn} hover:text-destructive`} aria-label={`Delete ${BLOCK_LABELS[block.type]}`} onClick={() => h.onRemove(block.id)}><Trash2 /></button>
      </span>
    </li>
  )
}

/** The email as an outline: the quickest way to find, reorder or delete a block in a long email. */
export function LayersPanel({ design, selectedId, ...h }: Props) {
  if (design.blocks.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">The email is empty. Add a block to see it here.</p>
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Every block in the email, top to bottom. Click one to edit it.</p>
      <ul className="space-y-0.5">
        {design.blocks.map((block, i) => (
          <li key={block.id} className="list-none">
            <ul>
              <Row block={block} depth={0} selected={selectedId === block.id} first={i === 0} last={i === design.blocks.length - 1} {...h} />
              {block.type === 'columns' &&
                block.columns.map((column, c) => (
                  <li key={c} className="list-none">
                    <p className="py-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase" style={{ paddingLeft: 22 }}>Column {c + 1}</p>
                    <ul>
                      {column.blocks.length === 0 && <li className="py-1 text-xs text-muted-foreground" style={{ paddingLeft: 38 }}>Empty</li>}
                      {column.blocks.map((leaf, j) => (
                        <Row key={leaf.id} block={leaf} depth={2} selected={selectedId === leaf.id} first={j === 0} last={j === column.blocks.length - 1} {...h} />
                      ))}
                    </ul>
                  </li>
                ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  )
}
