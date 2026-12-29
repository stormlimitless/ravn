'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { AlignLeft, ChevronDown, Layers, ChevronLeft, Eye, Image as ImageIcon, Monitor, MousePointerClick, Plus, Redo2, Settings2, Smartphone, Sparkles, Type, Undo2 } from 'lucide-react'
import { LivePreview } from '@/components/live-preview'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { blankBlock, renderDesign, type CampaignDesign, type DesignBlock } from '@/lib/campaigns/design'
import { addressLines, containsAddress, FOOTER_TEXT } from '@/lib/campaigns/footer'
import { inlineToText } from '@/lib/campaigns/rich-text'
import { previewContext } from '@/lib/campaigns/sample'
import { saveAsTemplateAction } from '../[id]/actions'
import { TestEmailForm } from '../[id]/test-email-form'
import { saveTemplateDesignAction, saveTemplateDesignAndExitAction } from '../../templates/actions'
import { autosaveDesignAction, saveAndExitDesignAction, templateDesignAction } from './actions'
import { AddPanel } from './add-panel'
import { duplicateBlock, findBlock, insertBlock, insertBlocks, moveBlock, nudgeBlock, removeBlock, updateBlock, type DropTarget } from './block-ops'
import { Canvas, type DragPayload } from './canvas'
import type { EditorResources } from './editor-resources'
import { Inspector } from './inspector'
import { LayersPanel } from './layers-panel'
import { OptimizePanel } from './optimize-panel'
import { StylesPanel } from './styles-panel'
import { useDesignEditor } from './use-design-editor'

/**
 * What the document belongs to. A campaign draft autosaves as you go; a template only saves when
 * asked, because every save of a template is a new version.
 */
export type DesignTarget =
  | { kind: 'campaign'; id: string; from: string; fromName: string | null; previewText: string }
  | { kind: 'template'; slug: string }

type Props = {
  target: DesignTarget
  name: string
  subject: string
  postalAddress: string | null
  initialDesign: CampaignDesign
  initialText: string
  resources: EditorResources
  templates: Array<{ id: string; name: string }>
  /** True when the document was derived from the stored html rather than read from `design`. */
  migrated: boolean
  /** Surfaced from the URL after an action that bounced back into the builder. */
  notice: { kind: 'error' | 'saved'; message: string } | null
}

const RAIL = [
  { id: 'add', label: 'Add', icon: Plus },
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'styles', label: 'Styles', icon: Settings2 },
  { id: 'optimize', label: 'Optimize', icon: Sparkles },
] as const

type PanelId = (typeof RAIL)[number]['id']

const EXIT_FORM = 'save-and-exit'

const QUICK_ADD = [
  { type: 'heading', label: 'Heading', icon: Type },
  { type: 'paragraph', label: 'Paragraph', icon: AlignLeft },
  { type: 'image', label: 'Image', icon: ImageIcon },
  { type: 'button', label: 'Button', icon: MousePointerClick },
] as const

function Envelope({ from, fromName, subject, previewText }: { from: string; fromName: string | null; subject: string; previewText: string }) {
  const sender = fromName || from
  return (
    <div className="flex items-start gap-3 rounded-lg border bg-background px-4 py-3 text-sm shadow-xs" title="How the email shows up in an inbox. Change these on the campaign page.">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-semibold text-brand-foreground uppercase" aria-hidden>{(sender || '?').slice(0, 1)}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate">
          <span className="font-semibold">{sender || <span className="text-muted-foreground">No sender yet</span>}</span>
          {fromName && from && <span className="ml-1.5 text-xs text-muted-foreground">{from}</span>}
        </p>
        <p className="truncate font-medium">{subject || <span className="font-normal text-muted-foreground">No subject yet</span>}</p>
        <p className="truncate text-muted-foreground">{previewText || 'No preview text: inboxes show the first words of the email instead.'}</p>
      </div>
    </div>
  )
}

function FooterPreview({ html, postalAddress }: { html: string; postalAddress: string | null }) {
  const unsubscribe = !html.includes('unsubscribeUrl')
  const address = postalAddress?.trim() && !containsAddress(html, postalAddress) ? addressLines(postalAddress).join(', ') : null
  if (!unsubscribe && !address) return null
  return (
    <div className="mt-4 border-t border-dashed pt-3 text-center text-xs text-muted-foreground">
      {unsubscribe && <p>{FOOTER_TEXT} <span className="underline">Unsubscribe</span>.</p>}
      {address && <p>{address}</p>}
      <p className="mt-1 text-[10px] font-medium tracking-wide uppercase">Added by ravn when sent</p>
    </div>
  )
}

const SAVE_LABELS: Record<string, string> = { clean: 'All changes saved', pending: 'Unsaved changes', saving: 'Saving…', saved: 'Changes saved' }

export function DesignEditor({ target, name, subject, postalAddress, initialDesign, initialText, resources, templates, migrated, notice }: Props) {
  const isTemplate = target.kind === 'template'
  const editor = useDesignEditor(
    (design, text) => (target.kind === 'campaign' ? autosaveDesignAction({ id: target.id, design, text }) : saveTemplateDesignAction({ slug: target.slug, design, text })),
    initialDesign,
    initialText,
    { seed: migrated, autosave: !isTemplate },
  )
  const [panel, setPanel] = useState<PanelId>('add')
  // Phones only: the side panel is a bottom sheet over the canvas, closed until a tab is tapped.
  const [sheetOpen, setSheetOpen] = useState(false)
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [drag, setDrag] = useState<DragPayload | null>(null)
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [dialog, setDialog] = useState<'preview' | 'test' | 'template' | 'change-template' | null>(null)
  const [templateError, setTemplateError] = useState<string | null>(null)
  const [pendingTemplate, startTemplate] = useTransition()

  const { design, text, status } = editor
  // The same render the save action performs, so Preview and "Save as a template" show the email
  // that would actually be stored.
  const html = useMemo(() => renderDesign(design, { baseUrl: resources.baseUrl }), [design, resources.baseUrl])
  const previewData = useMemo(() => previewContext({ name, subject }), [name, subject])
  const selected = useMemo(() => {
    if (!selectedId) return null
    const top = design.blocks.find((b) => b.id === selectedId)
    if (top) return top
    for (const block of design.blocks) {
      if (block.type !== 'columns') continue
      const leaf = block.columns.flatMap((c) => c.blocks).find((b) => b.id === selectedId)
      if (leaf) return leaf as DesignBlock
    }
    return null
  }, [design.blocks, selectedId])

  // ⌘S saves now instead of opening the browser's save-page dialog.
  const { saveNow } = editor
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 's') return
      e.preventDefault()
      saveNow()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [saveNow])

  // ⌘Z / ⌘⇧Z over the document's own history. Fields keep the browser's text undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return
      e.preventDefault()
      if (e.shiftKey) editor.redo()
      else editor.undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editor])

  const endDrag = () => {
    setDrag(null)
    setDropTarget(null)
  }

  const handlers = {
    stacked: device === 'mobile',
    selectedId,
    editingId,
    onEditing: setEditingId,
    // `text` is the plain reading and the fallback when there is no markup, so it has to follow:
    // otherwise clearing a block on the canvas would ship the old copy the fallback still holds.
    onText: (id: string, html: string) => {
      // Blur re-commits what the last keystroke already stored; without this that is a no-op
      // history entry, and every one of them clears the redo stack.
      const current = findBlock(design.blocks, id)
      if (current && 'html' in current && current.html === html) return
      editor.setBlocks(updateBlock(design.blocks, id, { html, text: inlineToText(html) } as Partial<DesignBlock>), `text:${id}`)
    },
    drag,
    dropTarget,
    onSelect: setSelectedId,
    onDragStart: setDrag,
    onDragEnd: endDrag,
    onDropTarget: setDropTarget,
    onDrop: (target: DropTarget) => {
      if (drag?.kind === 'new') {
        editor.setBlocks(insertBlock(design.blocks, drag.block, target))
        setSelectedId(drag.block.id)
      } else if (drag?.kind === 'section' && target.kind === 'root') {
        editor.setBlocks(insertBlocks(design.blocks, drag.blocks, target.index))
        setSelectedId(null)
      } else if (drag?.kind === 'move') {
        editor.setBlocks(moveBlock(design.blocks, drag.id, target))
      }
      endDrag()
    },
    onInsert: (index: number, blocks: DesignBlock[]) => {
      editor.setBlocks(insertBlocks(design.blocks, blocks, index))
      setSelectedId(blocks.length === 1 ? blocks[0].id : null)
    },
    onNudge: (id: string, delta: -1 | 1) => editor.setBlocks(nudgeBlock(design.blocks, id, delta)),
    onDuplicate: (id: string) => {
      const next = duplicateBlock(design.blocks, id)
      editor.setBlocks(next.blocks)
      setSelectedId(next.id)
    },
    onRemove: (id: string) => {
      editor.setBlocks(removeBlock(design.blocks, id))
      setSelectedId(null)
    },
  }

  // Shortcuts on the selected block. Nothing fires while the caret is in text or a field, where
  // Backspace and the arrows mean what they always mean.
  const latest = useRef({ handlers, selectedId })
  useEffect(() => {
    latest.current = { handlers, selectedId }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return
      const { handlers: h, selectedId: id } = latest.current
      if (!id) return
      if (e.key === 'Escape') h.onSelect(null)
      else if (e.key === 'Delete' || e.key === 'Backspace') h.onRemove(id)
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') h.onDuplicate(id)
      else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) h.onNudge(id, e.key === 'ArrowUp' ? -1 : 1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // On a phone the settings sheet covers the lower part of the canvas, so bring the block it edits to the top.
  useEffect(() => {
    if (!selectedId || !window.matchMedia('(max-width: 767px)').matches) return
    document.querySelector(`[data-block="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [selectedId])

  const append = (block: DesignBlock) => {
    editor.setBlocks(insertBlock(design.blocks, block, { kind: 'root', index: design.blocks.length }))
    setSelectedId(block.id)
  }

  const changeTemplate = (templateId: string) => {
    setTemplateError(null)
    startTemplate(async () => {
      const result = await templateDesignAction(templateId)
      if ('error' in result) {
        setTemplateError(result.error)
        return
      }
      editor.replaceDesign(result.design)
      setSelectedId(null)
      setDialog(null)
    })
  }

  const saveLabel = status.state === 'error' ? (status.message ?? 'Could not save') : isTemplate && status.state === 'saved' ? 'Saved as a new version' : SAVE_LABELS[status.state]

  // A template has no autosave, so leaving with edits would lose them without this.
  const unsaved = isTemplate && (status.state === 'pending' || status.state === 'error')
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        {/* Submits the same save as the main button: a plain link would drop a pending autosave. */}
        <Button type="submit" form={EXIT_FORM} size="icon-sm" variant="ghost" aria-label="Save and go back"><ChevronLeft /></Button>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">
          {isTemplate && <span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">Template</span>}
          {name || 'Untitled campaign'}
        </p>
        <div className="flex items-center gap-1.5">
          <span className={`mr-1 hidden text-xs sm:inline ${status.state === 'error' ? 'text-destructive' : 'text-muted-foreground'}`} role="status">{saveLabel}</span>
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Undo" disabled={!editor.canUndo} onClick={editor.undo}><Undo2 /></Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Redo" disabled={!editor.canRedo} onClick={editor.redo}><Redo2 /></Button>
          <Button type="button" size="sm" variant="ghost" aria-label="Preview" onClick={() => setDialog('preview')}><Eye /> <span className="hidden sm:inline">Preview</span></Button>
          {isTemplate ? (
            <Button type="button" size="sm" variant="outline" disabled={status.state !== 'pending' && status.state !== 'error'} onClick={editor.saveNow}>Save</Button>
          ) : (
            <Button type="button" size="sm" variant="outline" className="hidden sm:inline-flex" onClick={() => setDialog('test')}>Send test</Button>
          )}
          <form id={EXIT_FORM} action={target.kind === 'campaign' ? saveAndExitDesignAction : saveTemplateDesignAndExitAction} className="relative flex">
            <input type="hidden" name="id" value={target.kind === 'campaign' ? target.id : target.slug} />
            <input type="hidden" name="design" value={JSON.stringify(design)} />
            <input type="hidden" name="text" value={text} />
            <Button type="submit" size="sm" className="rounded-r-none">Save<span className="hidden sm:inline">&nbsp;and exit</span></Button>
            <Button type="button" size="sm" aria-label="More save options" className="rounded-l-none border-l border-primary-foreground/20 px-1.5" onClick={() => setMenuOpen((v) => !v)}><ChevronDown /></Button>
            {menuOpen && (
              <>
                {/* Clicking anywhere else, or Escape, closes it — the dialogs here already do. */}
                <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-20 cursor-default" onClick={() => setMenuOpen(false)} />
                <div className="absolute top-full right-0 z-30 mt-1 w-56 rounded-lg bg-popover p-1 text-sm shadow-md ring-1 ring-foreground/10" onKeyDown={(e) => e.key === 'Escape' && setMenuOpen(false)}>
                  {!isTemplate && (
                    <>
                      <button type="button" className="w-full rounded-md px-2 py-1.5 text-left hover:bg-muted sm:hidden" onClick={() => { setMenuOpen(false); setDialog('test') }}>Send a test</button>
                      <button type="button" className="w-full rounded-md px-2 py-1.5 text-left hover:bg-muted" onClick={() => { setMenuOpen(false); setDialog('template') }}>Save as a template</button>
                    </>
                  )}
                  <button type="button" className="w-full rounded-md px-2 py-1.5 text-left hover:bg-muted" onClick={() => { setMenuOpen(false); setDialog('change-template') }}>Change template</button>
                </div>
              </>
            )}
          </form>
        </div>
      </header>

      {notice && (
        <p className={`border-b px-3 py-1.5 text-xs ${notice.kind === 'error' ? 'bg-destructive/10 text-destructive' : 'bg-muted/50 text-muted-foreground'}`} role="status">
          {notice.message}
        </p>
      )}

      {migrated && !isTemplate && (
        <p className="border-b bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground">
          This campaign was built before the visual editor. Its content has been brought across and is being saved as an editable design — nothing is lost.
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <nav className="flex shrink-0 justify-around border-t bg-background py-1 md:w-14 md:flex-col md:items-center md:justify-start md:gap-1 md:border-t-0 md:border-r md:py-2" aria-label="Editor panels">
          {RAIL.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={panel === item.id && !selected}
              onClick={() => {
                setSheetOpen(!(sheetOpen && panel === item.id && !selected))
                setPanel(item.id)
                setSelectedId(null)
              }}
              className={`flex w-12 flex-col items-center gap-0.5 rounded-lg py-2 text-[10px] font-medium transition-colors ${panel === item.id && !selected ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60'}`}
            >
              <item.icon className="size-4" />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="relative flex min-h-0 min-w-0 flex-1">
          <aside
            aria-label="Editor panel"
            className={`${selected || sheetOpen ? 'block' : 'hidden'} absolute inset-x-0 bottom-0 z-30 max-h-[60%] overflow-y-auto rounded-t-xl border-t bg-background p-3 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] md:static md:block md:max-h-none md:w-80 md:shrink-0 md:rounded-none md:border-t-0 md:border-r md:shadow-none`}
          >
            {!selected && (
              <button type="button" aria-label="Close panel" onClick={() => setSheetOpen(false)} className="mx-auto mb-2 block h-1.5 w-10 rounded-full bg-muted-foreground/30 md:hidden" />
            )}
            {selected ? (
              <Inspector
                block={selected}
                resources={resources}
                topLevel={design.blocks.some((b) => b.id === selected.id)}
                onPatch={(patch) => editor.setBlocks(updateBlock(design.blocks, selected.id, patch))}
                onDuplicate={() => handlers.onDuplicate(selected.id)}
                onRemove={() => handlers.onRemove(selected.id)}
                onClose={() => setSelectedId(null)}
              />
            ) : panel === 'add' ? (
              <AddPanel onDragStart={setDrag} onDragEnd={endDrag} onAppend={append} onAppendMany={(blocks) => {
                editor.setBlocks(insertBlocks(design.blocks, blocks, design.blocks.length))
                setSelectedId(blocks[0]?.id ?? null)
            }} />
            ) : panel === 'layers' ? (
              <LayersPanel design={design} selectedId={selectedId} onSelect={setSelectedId} onNudge={handlers.onNudge} onRemove={handlers.onRemove} />
            ) : panel === 'styles' ? (
              <StylesPanel styles={design.styles} brandColors={resources.brandColors} brandFonts={resources.brandFonts} onChange={editor.setStyles} />
            ) : (
              <OptimizePanel design={design} text={text} onTextChange={editor.setText} />
            )}
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="hidden items-center justify-center gap-1 border-b py-1.5 md:flex">
              {(['desktop', 'mobile'] as const).map((d) => {
                const Icon = d === 'desktop' ? Monitor : Smartphone
                return (
                  <button key={d} type="button" aria-pressed={device === d} onClick={() => setDevice(d)} className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${device === d ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60'}`}>
                    <Icon className="size-3.5" /> {d === 'desktop' ? 'Desktop' : 'Mobile'}
                  </button>
                )
              })}
            </div>
            <Canvas
              design={design}
              width={device === 'desktop' ? 600 : 375}
              h={handlers}
              envelope={target.kind === 'campaign' ? <Envelope from={target.from} fromName={target.fromName} subject={subject} previewText={target.previewText} /> : undefined}
              footer={<FooterPreview html={html} postalAddress={postalAddress} />}
              empty={
                <div className="rounded-lg border border-dashed px-6 py-12 text-center">
                  <p className="font-medium">Start your email</p>
                  <p className="mt-1 text-sm text-muted-foreground">Add a first block, or drag one in from the left.</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {QUICK_ADD.map(({ type, label, icon: Icon }) => (
                      <Button key={type} type="button" size="sm" variant="outline" aria-label={`Add a ${label.toLowerCase()}`} onClick={(e) => { e.stopPropagation(); append(blankBlock(type)) }}><Icon /> {label}</Button>
                    ))}
                  </div>
                </div>
              }
            />
          </div>
        </div>
      </div>

      <Dialog open={dialog === 'preview'} onOpenChange={(open) => setDialog(open ? 'preview' : null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Preview</DialogTitle>
            <DialogDescription>The rendered email with sample contact data substituted.</DialogDescription>
          </DialogHeader>
          <LivePreview subject={subject} html={html} text={text || null} data={previewData} height={460} />
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === 'test'} onOpenChange={(open) => setDialog(open ? 'test' : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send a test email</DialogTitle>
            <DialogDescription>Tests use the draft as it is saved, so save first if you have just made a change.</DialogDescription>
          </DialogHeader>
          {target.kind === 'campaign' && <TestEmailForm campaignId={target.id} />}
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === 'template'} onOpenChange={(open) => setDialog(open ? 'template' : null)}>
        <DialogContent>
          <form action={saveAsTemplateAction} className="space-y-4">
            <input type="hidden" name="id" value={target.kind === 'campaign' ? target.id : ''} />
            <input type="hidden" name="html" value={html} />
            <input type="hidden" name="design" value={JSON.stringify(design)} />
            <input type="hidden" name="text" value={text} />
            <DialogHeader>
              <DialogTitle>Save as a template</DialogTitle>
              <DialogDescription>Reuse this design in future campaigns. The rendered design is copied; the campaign keeps its own content.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1">
              <Label htmlFor="templateName">Template name</Label>
              <Input id="templateName" name="name" defaultValue={name} required />
            </div>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
              <Button type="submit">Save template</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === 'change-template'} onOpenChange={(open) => setDialog(open ? 'change-template' : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change template</DialogTitle>
            <DialogDescription>Replaces everything in the canvas with the template&apos;s blocks. Undo brings your current design back.</DialogDescription>
          </DialogHeader>
          {templates.length === 0 ? (
            <p className="text-sm text-muted-foreground">No saved templates yet.</p>
          ) : (
            <ul className="max-h-72 space-y-1 overflow-auto">
              {templates.map((t) => (
                <li key={t.id}>
                  <button type="button" disabled={pendingTemplate} onClick={() => changeTemplate(t.id)} className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50">
                    {t.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {templateError && <p className="text-sm text-destructive">{templateError}</p>}
        </DialogContent>
      </Dialog>
    </div>
  )
}
