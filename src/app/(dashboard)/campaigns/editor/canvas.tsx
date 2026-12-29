'use client'

import { Fragment, type CSSProperties, type DragEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Copy, GripVertical, Play, Trash2 } from 'lucide-react'
import { placeholderImage } from '@/lib/email/catalog/blocks'
import { SOCIAL_LABELS, type Align, type CampaignDesign, type ColumnLeaf, type DesignBlock, type DesignStyles, type MobileTextStyle, type TextRole, type TextStyle } from '@/lib/campaigns/design'
import { canDrop, type DropTarget } from './block-ops'
import { Inserter } from './inserter'
import { RichTextBlock } from './rich-text-block'
import { TextToolbar } from './text-toolbar'

/**
 * The centre-stage rendering of the email. It approximates the output rather than embedding it:
 * blocks have to be selectable, hoverable and drop targets, which an iframe of the rendered HTML
 * cannot be. The one exception is the Code block, whose author-supplied HTML is never injected into
 * the dashboard as markup — it goes into a sandboxed iframe, the same way template thumbnails do.
 */

export type DragPayload = { kind: 'new'; block: DesignBlock } | { kind: 'section'; blocks: DesignBlock[] } | { kind: 'move'; id: string }

type Handlers = {
  /** True on the mobile canvas, where columns stack the way the sent email's media query does. */
  stacked: boolean
  selectedId: string | null
  /** The block whose text has the caret: it must not also be draggable. */
  editingId: string | null
  onEditing: (id: string | null) => void
  onText: (id: string, html: string) => void
  drag: DragPayload | null
  dropTarget: DropTarget | null
  onSelect: (id: string | null) => void
  onDragStart: (payload: DragPayload) => void
  onDragEnd: () => void
  onDropTarget: (target: DropTarget | null) => void
  onDrop: (target: DropTarget) => void
  onNudge: (id: string, delta: -1 | 1) => void
  onDuplicate: (id: string) => void
  onRemove: (id: string) => void
  onInsert: (index: number, blocks: DesignBlock[]) => void
}

const FALLBACK_FONT = 'Helvetica, Arial, sans-serif'

function fontOf(name: string | null): string {
  return name ? `'${name}', ${FALLBACK_FONT}` : FALLBACK_FONT
}

function textCss(s: TextStyle, override: { align: Align | null; color: string | null }, mobile?: MobileTextStyle): CSSProperties {
  const size = mobile?.size ?? s.size
  const lineHeight = mobile?.lineHeight ?? s.lineHeight
  return {
    margin: 0,
    whiteSpace: 'pre-wrap',
    fontFamily: fontOf(s.font),
    fontSize: size,
    lineHeight: `${Math.round(size * lineHeight)}px`,
    letterSpacing: s.letterSpacing,
    color: override.color ?? s.color,
    textAlign: override.align ?? s.align,
    direction: s.direction,
    fontWeight: s.bold ? 700 : 400,
    fontStyle: s.italic ? 'italic' : 'normal',
    textDecoration: s.underline ? 'underline' : 'none',
  }
}

/** In the dashboard the asset route is reachable with the session cookie, so a relative path is right here. */
function previewSrc(assetId: string | null, src: string, label: string, width: number, height: number): string {
  if (assetId) return `/api/assets/${assetId}`
  return src || placeholderImage(label, width, Math.max(1, height))
}

function sameTarget(a: DropTarget | null, b: DropTarget): boolean {
  if (!a) return false
  if (a.kind === 'root' && b.kind === 'root') return a.index === b.index
  return a.kind === 'column' && b.kind === 'column' && a.columnsId === b.columnsId && a.column === b.column && a.index === b.index
}

function draggedType(drag: DragPayload | null, design: CampaignDesign): DesignBlock['type'] | null {
  if (!drag) return null
  if (drag.kind === 'new') return drag.block.type
  // Rows only, like columns: borrowing that type gives a section the same root-only drop rule.
  if (drag.kind === 'section') return 'columns'
  const top = design.blocks.find((b) => b.id === drag.id)
  if (top) return top.type
  for (const block of design.blocks) {
    if (block.type !== 'columns') continue
    const leaf = block.columns.flatMap((c) => c.blocks).find((b) => b.id === drag.id)
    if (leaf) return leaf.type
  }
  return null
}

function DropZone({ target, design, h, inline }: { target: DropTarget; design: CampaignDesign; h: Handlers; inline?: boolean }) {
  const type = draggedType(h.drag, design)
  const allowed = type !== null && canDrop(target, type)
  const active = allowed && sameTarget(h.dropTarget, target)
  // Only at the root: inside a column the cell already says where content goes.
  const dragging = allowed && !inline && h.drag !== null
  const accept = (e: DragEvent) => {
    if (!allowed) return
    e.preventDefault()
    e.stopPropagation()
    h.onDropTarget(target)
  }
  return (
    <div
      data-slot="drop-zone"
      onDragEnter={accept}
      onDragOver={accept}
      onDragLeave={() => h.onDropTarget(null)}
      onDrop={(e) => {
        if (!allowed) return
        e.preventDefault()
        e.stopPropagation()
        h.onDrop(target)
      }}
      className={inline ? 'h-3' : dragging ? 'w-full py-1' : 'group/zone relative h-3 w-full pointer-coarse:h-8'}
    >
      {!inline && !h.drag && target.kind === 'root' && <Inserter onInsert={(blocks) => h.onInsert(target.index, blocks)} />}
      {dragging ? (
        <div className={`flex items-center justify-center rounded-lg border-2 border-dashed py-6 text-xs font-medium transition-colors ${active ? 'border-primary bg-primary/5 text-primary' : 'border-primary/30 text-muted-foreground'}`}>
          Drop content here
        </div>
      ) : (
        <div className={`mx-auto h-0.5 rounded-full transition-colors ${active ? 'bg-primary' : 'bg-transparent'}`} style={{ width: active ? '100%' : '92%' }} />
      )}
    </div>
  )
}

function Toolbar({ id, h, canUp, canDown, text, isParagraph }: { id: string; h: Handlers; canUp: boolean; canDown: boolean; text: boolean; isParagraph: boolean }) {
  const btn = 'flex size-6 items-center justify-center rounded-md text-foreground/70 pointer-coarse:size-8 hover:bg-muted hover:text-foreground disabled:opacity-30 [&_svg]:size-3.5'
  // Clear of the block, not overlapping it: the text underneath has to stay clickable.
  return (
    <div className="absolute right-1 -top-8 z-10 pointer-coarse:-top-10 flex items-center gap-0.5 rounded-lg border bg-background p-0.5 shadow-sm">
      <span className="flex size-6 cursor-grab items-center pointer-coarse:hidden justify-center text-muted-foreground [&_svg]:size-3.5"><GripVertical /></span>
      {text && (
        <>
          <TextToolbar blockId={id} lists={isParagraph} onChange={(html) => h.onText(id, html)} />
          <span className="mx-0.5 h-4 w-px bg-border" />
        </>
      )}
      <button type="button" className={btn} aria-label="Move up" disabled={!canUp} onClick={() => h.onNudge(id, -1)}><ArrowUp /></button>
      <button type="button" className={btn} aria-label="Move down" disabled={!canDown} onClick={() => h.onNudge(id, 1)}><ArrowDown /></button>
      <button type="button" className={btn} aria-label="Duplicate block" onClick={() => h.onDuplicate(id)}><Copy /></button>
      <button type="button" className={`${btn} text-destructive hover:text-destructive`} aria-label="Delete block" onClick={() => h.onRemove(id)}><Trash2 /></button>
    </div>
  )
}

function LeafPreview({ block, styles, h }: { block: ColumnLeaf; styles: DesignStyles; h: Handlers }) {
  switch (block.type) {
    case 'heading': {
      const role = `h${block.level}` as TextRole
      return (
        <RichTextBlock
          id={block.id}
          html={block.html}
          text={block.text}
          placeholder="Heading"
          style={textCss(styles.text[role], block, h.stacked ? styles.mobile[role] : undefined)}
          onChange={(html) => h.onText(block.id, html)}
          onEditing={(editing) => h.onEditing(editing ? block.id : null)}
        />
      )
    }
    case 'paragraph':
      return (
        <RichTextBlock
          id={block.id}
          html={block.html}
          text={block.text}
          placeholder="Write something here."
          style={textCss(styles.text.p, block, h.stacked ? styles.mobile.p : undefined)}
          onChange={(html) => h.onText(block.id, html)}
          onEditing={(editing) => h.onEditing(editing ? block.id : null)}
        />
      )
    case 'button': {
      const align = block.align ?? styles.button.align
      return (
        <div style={{ textAlign: align }}>
          <span
            style={{
              display: block.fullWidth || styles.button.fullWidth ? 'block' : 'inline-block',
              padding: `${styles.button.paddingY}px ${styles.button.paddingX}px`,
              borderRadius: styles.button.radius,
              background: styles.button.background,
              color: styles.button.color,
              fontFamily: fontOf(styles.text.p.font),
              fontSize: styles.button.fontSize,
              fontWeight: 700,
            }}
          >
            {block.label || 'Button'}
          </span>
        </div>
      )
    }
    case 'image':
    case 'logo': {
      const label = block.type === 'logo' ? 'Logo' : 'Image'
      const height = block.height > 0 ? block.height : Math.round(block.width * 0.625)
      return (
        <div style={{ textAlign: block.align ?? (block.type === 'logo' ? 'center' : 'left') }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewSrc(block.assetId, block.src, label, block.width, height)} alt={block.alt} style={{ display: 'inline-block', width: '100%', maxWidth: block.width, height: 'auto', borderRadius: block.type === 'image' ? block.radius : 0 }} />
        </div>
      )
    }
    case 'social': {
      const links = block.links.filter((l) => l.href)
      return (
        <div style={{ ...textCss(styles.text.p, { align: block.align ?? 'center', color: styles.link.color }), textDecoration: styles.link.underline ? 'underline' : 'none' }}>
          {links.length === 0 ? <span style={{ color: styles.text.p.color, opacity: 0.6 }}>Add a link to each network</span> : links.map((l) => SOCIAL_LABELS[l.platform]).join('  ·  ')}
        </div>
      )
    }
    case 'video': {
      const height = Math.round(block.width * 0.625)
      return (
        <div className="space-y-1" style={{ textAlign: block.align ?? 'center' }}>
          <div className="relative inline-block w-full" style={{ maxWidth: block.width }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewSrc(block.thumbnailAssetId, block.thumbnailSrc, '▶  Play video', block.width, height)} alt={block.title} style={{ display: 'block', width: '100%', height: 'auto' }} />
            <span className="absolute inset-0 flex items-center justify-center"><span className="flex size-12 items-center justify-center rounded-full bg-black/55 text-white"><Play className="size-5" /></span></span>
          </div>
          <div style={{ ...textCss(styles.text.p, { align: block.align ?? 'center', color: styles.link.color }), fontSize: 14 }}>{block.title}</div>
        </div>
      )
    }
    case 'code':
      return (
        <div className="space-y-1">
          <p className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">Custom HTML</p>
          <iframe title="Custom HTML" sandbox="" srcDoc={block.html} tabIndex={-1} className="pointer-events-none w-full rounded border bg-white" style={{ height: 180 }} />
        </div>
      )
    case 'survey':
      return (
        <div className="space-y-2">
          {block.intro && <div style={textCss(styles.text.p, { align: null, color: null })}>{block.intro}</div>}
          <div style={{ textAlign: styles.button.align }}>
            <span style={{ display: 'inline-block', padding: '14px 30px', borderRadius: styles.button.radius, background: styles.button.background, color: styles.button.color, fontSize: 15, fontWeight: 700 }}>{block.label || 'Take the survey'}</span>
          </div>
          {!block.url && <p className="text-xs text-amber-700">Choose a published survey so this links somewhere.</p>}
        </div>
      )
  }
}

function ColumnCell({ block, column, index, design, h }: { block: Extract<DesignBlock, { type: 'columns' }>; column: { blocks: ColumnLeaf[] }; index: number; design: CampaignDesign; h: Handlers }) {
  return (
    <div className="min-w-0 flex-1 rounded border border-dashed border-transparent hover:border-border">
      <DropZone target={{ kind: 'column', columnsId: block.id, column: index, index: 0 }} design={design} h={h} inline />
      {column.blocks.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">Drop content here</p>}
      {column.blocks.map((leaf, i) => (
        <Fragment key={leaf.id}>
          <BlockShell block={leaf} design={design} h={h} canUp={i > 0} canDown={i < column.blocks.length - 1} />
          <DropZone target={{ kind: 'column', columnsId: block.id, column: index, index: i + 1 }} design={design} h={h} inline />
        </Fragment>
      ))}
    </div>
  )
}

function BlockShell({ block, design, h, canUp, canDown }: { block: DesignBlock; design: CampaignDesign; h: Handlers; canUp: boolean; canDown: boolean }) {
  const selected = h.selectedId === block.id
  const styles = design.styles
  const hiddenHere = block.layout?.hiddenOn === (h.stacked ? 'mobile' : 'desktop')
  return (
    <div
      data-block={block.id}
      draggable={h.editingId !== block.id}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', block.id)
        e.dataTransfer.effectAllowed = 'move'
        h.onDragStart({ kind: 'move', id: block.id })
      }}
      onDragEnd={h.onDragEnd}
      onClick={(e) => {
        e.stopPropagation()
        h.onSelect(block.id)
      }}
      style={{
        background: block.layout?.background ?? undefined,
        paddingTop: block.layout?.paddingTop,
        paddingBottom: block.layout?.paddingBottom,
        // Hidden rows stay visible to edit, faded, the way an editor has to show what it hides.
        opacity: hiddenHere ? 0.4 : undefined,
      }}
      className={`group/block relative scroll-mt-12 cursor-pointer rounded-sm px-1 py-0.5 outline-offset-2 ${selected ? 'outline-2 outline-primary' : 'hover:outline-1 hover:outline-primary/40'}`}
    >
      {hiddenHere && (
        <span className="absolute top-1 left-1 z-10 rounded bg-background/90 px-1 text-[10px] text-muted-foreground">
          Hidden on {block.layout?.hiddenOn}
        </span>
      )}
      {selected && <Toolbar id={block.id} h={h} canUp={canUp} canDown={canDown} text={block.type === 'heading' || block.type === 'paragraph'} isParagraph={block.type === 'paragraph'} />}
      {block.type === 'divider' ? (
        <div style={{ padding: `${styles.divider.spacing}px 0` }}>
          <div
            style={
              styles.divider.style === 'solid'
                ? { height: styles.divider.thickness, background: styles.divider.color }
                : { borderTop: `${styles.divider.thickness}px ${styles.divider.style} ${styles.divider.color}` }
            }
          />
        </div>
      ) : block.type === 'spacer' ? (
        <div className="flex items-center justify-center bg-[repeating-linear-gradient(45deg,transparent,transparent_6px,rgba(0,0,0,0.04)_6px,rgba(0,0,0,0.04)_12px)] text-[10px] text-muted-foreground" style={{ height: block.height }}>
          {block.height}px
        </div>
      ) : block.type === 'columns' ? (
        <div className={h.stacked ? 'flex flex-col' : 'flex gap-3'} style={{ gap: block.gap }}>
          {block.columns.map((column, i) => (
            <div key={i} className={h.stacked ? 'w-full' : block.columns.length === 2 && block.ratio !== 'equal' ? (block.ratio === 'wide-left' ? (i === 0 ? 'flex-[2]' : 'flex-[1]') : i === 0 ? 'flex-[1]' : 'flex-[2]') : 'flex-1'} style={{ minWidth: 0 }}>
              <ColumnCell block={block} column={column} index={i} design={design} h={h} />
            </div>
          ))}
        </div>
      ) : (
        <LeafPreview block={block} styles={styles} h={h} />
      )}
    </div>
  )
}

type CanvasProps = {
  design: CampaignDesign
  width: number
  h: Handlers
  /** The inbox view of the message: sender, subject and preview text. */
  envelope?: ReactNode
  /** What the send adds below the content, shown so the email is not judged without it. */
  footer?: ReactNode
  /** Rendered in place of the drop hint while the email is empty. */
  empty?: ReactNode
}

export function Canvas({ design, width, h, envelope, footer, empty }: CanvasProps) {
  const gutter = Math.max(0, Math.round((600 - design.styles.email.contentWidth) / 2))
  return (
    <div className="flex-1 overflow-auto bg-muted/60 p-6" onClick={() => h.onSelect(null)} onDragEnd={h.onDragEnd}>
      {envelope && <div className="mx-auto mb-3 transition-[width]" style={{ width, maxWidth: '100%' }}>{envelope}</div>}
      <div className="mx-auto rounded-sm shadow-sm ring-1 ring-black/5 transition-[width]" style={{ width, maxWidth: '100%', background: design.styles.email.contentBackground }}>
        <div style={{ padding: `24px ${Math.min(gutter, 32)}px` }}>
          <DropZone target={{ kind: 'root', index: 0 }} design={design} h={h} />
          {design.blocks.length === 0 && (empty ?? (
            <p className="rounded-lg border border-dashed py-14 text-center text-sm text-muted-foreground">Drag a block from the left to start building your email.</p>
          ))}
          {design.blocks.map((block, i) => (
            <Fragment key={block.id}>
              <BlockShell block={block} design={design} h={h} canUp={i > 0} canDown={i < design.blocks.length - 1} />
              <DropZone target={{ kind: 'root', index: i + 1 }} design={design} h={h} />
            </Fragment>
          ))}
          {footer}
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">An editable approximation of the email. Preview shows exactly what is sent.</p>
    </div>
  )
}
