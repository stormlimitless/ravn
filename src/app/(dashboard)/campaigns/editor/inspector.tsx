'use client'

import { ChevronLeft, Copy, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ALIGNS, HEADING_LEVELS, SOCIAL_LABELS, SOCIAL_PLATFORMS, type Align, type BlockLayout, type DesignBlock, type SocialPlatform } from '@/lib/campaigns/design'
import { setColumnCount } from './block-ops'
import type { EditorAsset, EditorResources } from './editor-resources'
import { CONTENT_ICONS } from './palette'
import { CodeEditor, mergeTagPaths } from '@/components/code-editor'
import { previewContext } from '@/lib/campaigns/sample'

type Patch = (patch: Partial<DesignBlock>) => void

/** Text is edited on the canvas now, so the panel says where rather than offering a second field. */
function CanvasHint() {
  return (
    <p className="rounded-md bg-muted/60 p-2 text-xs text-muted-foreground">
      Click the text on the canvas to edit it. Select a few words to make them bold, italic or a link.
      Merge tags such as {'{{contact.firstName}}'} are substituted when the email is sent.
    </p>
  )
}

/**
 * The label wraps its control rather than sitting beside it: the children are inputs, textareas,
 * selects and button groups, so there is no single id to point `htmlFor` at, and without the
 * association a screen reader announces every inspector field as unlabelled.
 */
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-xs text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

function AlignField({ value, onChange }: { value: Align | null; onChange: (a: Align | null) => void }) {
  return (
    <Field label="Alignment">
      <Select value={value ?? ''} onValueChange={(v) => onChange((ALIGNS as readonly string[]).includes(v ?? '') ? (v as Align) : null)} items={{ '': 'Inherit from styles', left: 'Left', center: 'Center', right: 'Right' }}>
        <SelectTrigger size="sm" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="">Inherit from styles</SelectItem>
          {ALIGNS.map((a) => <SelectItem key={a} value={a}>{a[0].toUpperCase() + a.slice(1)}</SelectItem>)}
        </SelectContent>
      </Select>
    </Field>
  )
}

function AssetPicker({ assets, selected, emptyHint, onPick }: { assets: EditorAsset[]; selected: string | null; emptyHint: string; onPick: (asset: EditorAsset | null) => void }) {
  if (assets.length === 0) return <p className="text-xs text-muted-foreground">{emptyHint}</p>
  return (
    <div className="grid max-h-56 grid-cols-3 gap-2 overflow-auto rounded-lg border p-2">
      {assets.map((asset) => (
        <button
          key={asset.id}
          type="button"
          title={asset.name}
          onClick={() => onPick(selected === asset.id ? null : asset)}
          className={`flex aspect-square items-center justify-center overflow-hidden rounded border bg-muted ${selected === asset.id ? 'ring-2 ring-primary' : ''}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/assets/${asset.id}`} alt={asset.name} loading="lazy" className="max-h-full max-w-full object-contain" />
        </button>
      ))}
    </div>
  )
}

const ASSET_WARNING = 'Content Studio files are served from an authenticated URL, so recipients may see a broken image until the file is hosted publicly. Paste a public URL for anything going to a real send.'

/**
 * Mailchimp's Layout panel: the row around the block, not the block itself. Only a top-level block
 * is a row — inside a column there is nothing to give a background or padding to.
 */
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

const clampPad = (value: string) => Math.min(200, Math.max(0, Math.trunc(Number(value) || 0)))

function LayoutSection({ layout, brandColors, onChange }: { layout: BlockLayout | undefined; brandColors: string[]; onChange: (next: BlockLayout) => void }) {
  const current: BlockLayout = layout ?? { background: null, paddingTop: 0, paddingBottom: 0, hiddenOn: null }
  const background = current.background ?? '#ffffff'
  return (
    <div className="space-y-3 border-t pt-3">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Layout</p>
      <Field label="Background">
        <div className="flex items-center gap-1.5">
          <input type="color" aria-label="Layout background" value={background} onChange={(e) => onChange({ ...current, background: e.target.value })} className="size-7 cursor-pointer rounded border bg-transparent p-0.5" />
          {/* Only a value the document would keep: anything else is dropped on save, and the
              canvas would have been showing a colour the email never gets. */}
          <Input value={current.background ?? ''} placeholder="Inherit" aria-label="Layout background hex" onChange={(e) => onChange({ ...current, background: HEX.test(e.target.value) ? e.target.value : null })} className="h-7 w-24 font-mono text-xs" />
          {current.background && <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...current, background: null })}>Clear</Button>}
        </div>
      </Field>
      {brandColors.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {brandColors.map((hex) => (
            <button key={hex} type="button" title={hex} aria-label={`Use ${hex}`} onClick={() => onChange({ ...current, background: hex })} className="size-4 rounded-sm border" style={{ background: hex }} />
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Padding top"><Input type="number" min={0} max={200} value={current.paddingTop} aria-label="Padding top" onChange={(e) => onChange({ ...current, paddingTop: clampPad(e.target.value) })} className="h-7" /></Field>
        <Field label="Padding bottom"><Input type="number" min={0} max={200} value={current.paddingBottom} aria-label="Padding bottom" onChange={(e) => onChange({ ...current, paddingBottom: clampPad(e.target.value) })} className="h-7" /></Field>
      </div>
      <Field label="Visibility">
        <Select
          value={current.hiddenOn ?? ''}
          onValueChange={(v) => onChange({ ...current, hiddenOn: v === 'mobile' || v === 'desktop' ? v : null })}
          items={{ '': 'Show everywhere', mobile: 'Hide on mobile', desktop: 'Hide on desktop' }}
        >
          <SelectTrigger size="sm" aria-label="Visibility" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="">Show everywhere</SelectItem>
            <SelectItem value="mobile">Hide on mobile</SelectItem>
            <SelectItem value="desktop">Hide on desktop</SelectItem>
          </SelectContent>
        </Select>
      </Field>
    </div>
  )
}

const CAMPAIGN_TAGS = mergeTagPaths(previewContext({ name: '', subject: '' }))

export function Inspector({ block, resources, topLevel, onPatch, onDuplicate, onRemove, onClose }: { block: DesignBlock; resources: EditorResources; topLevel: boolean; onPatch: Patch; onDuplicate: () => void; onRemove: () => void; onClose: () => void }) {
  const Icon = CONTENT_ICONS[block.type]
  const pickImage = (asset: EditorAsset | null) => onPatch({ assetId: asset?.id ?? null, width: asset?.width ?? 600, height: asset?.height ?? 0 } as Partial<DesignBlock>)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onClose} className="flex items-center gap-1 text-sm font-medium"><ChevronLeft className="size-4" /> <Icon className="size-4" /> {block.type[0].toUpperCase() + block.type.slice(1)}</button>
        <div className="flex gap-1">
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Duplicate block" onClick={onDuplicate}><Copy /></Button>
          <Button type="button" size="icon-sm" variant="ghost" className="text-destructive" aria-label="Delete block" onClick={onRemove}><Trash2 /></Button>
        </div>
      </div>

      {block.type === 'heading' && (
        <>
          <CanvasHint />
          <Field label="Level">
            <Select value={String(block.level)} onValueChange={(v) => onPatch({ level: (Number(v) || 2) as 1 | 2 | 3 | 4 })} items={Object.fromEntries(HEADING_LEVELS.map((l) => [String(l), `H${l}`]))}>
              <SelectTrigger size="sm" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{HEADING_LEVELS.map((l) => <SelectItem key={l} value={String(l)}>H{l}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <AlignField value={block.align} onChange={(align) => onPatch({ align })} />
        </>
      )}

      {block.type === 'paragraph' && (
        <>
          <CanvasHint />
          <AlignField value={block.align} onChange={(align) => onPatch({ align })} />
        </>
      )}

      {block.type === 'button' && (
        <>
          <Field label="Label"><Input value={block.label} onChange={(e) => onPatch({ label: e.target.value })} /></Field>
          <Field label="Link" hint="http, https, mailto and tel only."><Input value={block.href} onChange={(e) => onPatch({ href: e.target.value })} placeholder="https://…" /></Field>
          <AlignField value={block.align} onChange={(align) => onPatch({ align })} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={block.fullWidth} onChange={(e) => onPatch({ fullWidth: e.target.checked })} className="size-4" /> Full width</label>
        </>
      )}

      {block.type === 'divider' && <p className="text-sm text-muted-foreground">A 1px rule across the content. Its colour and spacing live in Styles → Divider.</p>}

      {block.type === 'spacer' && <Field label="Height (px)"><Input type="number" min={4} max={200} value={block.height} onChange={(e) => onPatch({ height: Number(e.target.value) || 4 })} /></Field>}

      {block.type === 'image' && (
        <>
          <Field label="From Content Studio" hint={block.assetId ? ASSET_WARNING : undefined}>
            <AssetPicker assets={resources.images} selected={block.assetId} emptyHint="No images in Content Studio yet. Upload some under Content, or paste a URL below." onPick={pickImage} />
          </Field>
          <Field label="Or an image URL"><Input value={block.src} onChange={(e) => onPatch({ src: e.target.value, assetId: null })} placeholder="https://…" disabled={!!block.assetId} /></Field>
          <Field label="Alt text" hint="Read aloud by screen readers and shown when images are blocked."><Input value={block.alt} onChange={(e) => onPatch({ alt: e.target.value })} /></Field>
          <Field label="Link (optional)"><Input value={block.href} onChange={(e) => onPatch({ href: e.target.value })} placeholder="https://…" /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Width (px)"><Input type="number" min={40} max={600} value={block.width} onChange={(e) => onPatch({ width: Number(e.target.value) || 600 })} /></Field>
            <Field label="Corner radius"><Input type="number" min={0} max={48} value={block.radius} onChange={(e) => onPatch({ radius: Number(e.target.value) || 0 })} /></Field>
          </div>
          <AlignField value={block.align} onChange={(align) => onPatch({ align })} />
        </>
      )}

      {block.type === 'logo' && (
        <>
          <Field label="Brand kit logo" hint={block.assetId ? ASSET_WARNING : undefined}>
            <AssetPicker assets={resources.logos} selected={block.assetId} emptyHint="No logos in the brand kit yet. Add one under Brand Kit, or paste a URL below." onPick={pickImage} />
          </Field>
          <Field label="Or a logo URL"><Input value={block.src} onChange={(e) => onPatch({ src: e.target.value, assetId: null })} placeholder="https://…" disabled={!!block.assetId} /></Field>
          <Field label="Alt text"><Input value={block.alt} onChange={(e) => onPatch({ alt: e.target.value })} /></Field>
          <Field label="Link (optional)"><Input value={block.href} onChange={(e) => onPatch({ href: e.target.value })} placeholder="https://…" /></Field>
          <Field label="Width (px)"><Input type="number" min={40} max={600} value={block.width} onChange={(e) => onPatch({ width: Number(e.target.value) || 160 })} /></Field>
          <AlignField value={block.align} onChange={(align) => onPatch({ align })} />
        </>
      )}

      {block.type === 'social' && (
        <>
          <div className="space-y-2">
            {block.links.map((link, i) => (
              <div key={i} className="flex items-end gap-1.5">
                <div className="w-28">
                  <Select value={link.platform} onValueChange={(v) => onPatch({ links: block.links.map((l, j) => (j === i ? { ...l, platform: (v ?? 'website') as SocialPlatform } : l)) })} items={SOCIAL_LABELS}>
                    <SelectTrigger size="sm" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{SOCIAL_PLATFORMS.map((p) => <SelectItem key={p} value={p}>{SOCIAL_LABELS[p]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <Input value={link.href} placeholder="https://…" onChange={(e) => onPatch({ links: block.links.map((l, j) => (j === i ? { ...l, href: e.target.value } : l)) })} className="h-7 flex-1 text-xs" />
                <Button type="button" size="icon-sm" variant="ghost" aria-label="Remove network" onClick={() => onPatch({ links: block.links.filter((_, j) => j !== i) })}><Trash2 /></Button>
              </div>
            ))}
          </div>
          <Button type="button" size="sm" variant="outline" disabled={block.links.length >= 8} onClick={() => onPatch({ links: [...block.links, { platform: 'website' as SocialPlatform, href: '' }] })}><Plus /> Add a network</Button>
          <p className="text-xs text-muted-foreground">Rendered as text links: ravn ships no social icon images, and remote icons are blocked by most inboxes anyway.</p>
          <AlignField value={block.align} onChange={(align) => onPatch({ align })} />
        </>
      )}

      {block.type === 'video' && (
        <>
          <div className="rounded-lg border border-amber-500/40 bg-amber-50 p-2 text-xs text-amber-800">No email client plays video inline. This renders a thumbnail that links out to the video.</div>
          <Field label="Video link"><Input value={block.href} onChange={(e) => onPatch({ href: e.target.value })} placeholder="https://youtu.be/…" /></Field>
          <Field label="Caption"><Input value={block.title} onChange={(e) => onPatch({ title: e.target.value })} /></Field>
          <Field label="Thumbnail from Content Studio" hint={block.thumbnailAssetId ? ASSET_WARNING : undefined}>
            <AssetPicker assets={resources.images} selected={block.thumbnailAssetId} emptyHint="No images in Content Studio yet — paste a thumbnail URL below." onPick={(asset) => onPatch({ thumbnailAssetId: asset?.id ?? null })} />
          </Field>
          <Field label="Or a thumbnail URL"><Input value={block.thumbnailSrc} onChange={(e) => onPatch({ thumbnailSrc: e.target.value, thumbnailAssetId: null })} placeholder="https://…" disabled={!!block.thumbnailAssetId} /></Field>
          <Field label="Width (px)"><Input type="number" min={80} max={600} value={block.width} onChange={(e) => onPatch({ width: Number(e.target.value) || 600 })} /></Field>
          <AlignField value={block.align} onChange={(align) => onPatch({ align })} />
        </>
      )}

      {block.type === 'code' && (
        <Field label="HTML" hint="Goes into the email exactly as written. The canvas and the preview render it inside a sandboxed frame, so it cannot touch the dashboard.">
          <CodeEditor label="Code block HTML" height="320px" tags={CAMPAIGN_TAGS} value={block.html} onChange={(html) => onPatch({ html })} />
        </Field>
      )}

      {block.type === 'survey' && (
        <>
          <Field label="Survey" hint={resources.surveys.some((s) => s.published) ? undefined : 'Only published surveys can be linked. Publish one under Surveys first.'}>
            <Select
              value={block.surveyId ?? ''}
              onValueChange={(v) => {
                const survey = resources.surveys.find((s) => s.id === v)
                onPatch({ surveyId: survey?.id ?? null, url: survey ? `${resources.baseUrl}/s/${survey.slug}` : '' })
              }}
              items={Object.fromEntries([['', 'No survey chosen'], ...resources.surveys.map((s) => [s.id, s.name])])}
            >
              <SelectTrigger size="sm" className="w-full"><SelectValue placeholder="Choose a survey" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="">No survey chosen</SelectItem>
                {resources.surveys.filter((s) => s.published).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Intro"><Textarea rows={3} value={block.intro} onChange={(e) => onPatch({ intro: e.target.value })} /></Field>
          <Field label="Button label"><Input value={block.label} onChange={(e) => onPatch({ label: e.target.value })} /></Field>
          {block.url && <p className="text-xs break-all text-muted-foreground">Links to {block.url}</p>}
        </>
      )}

      {topLevel && block.type !== 'divider' && block.type !== 'spacer' && <LayoutSection layout={block.layout} brandColors={resources.brandColors} onChange={(layout) => onPatch({ layout } as Partial<DesignBlock>)} />}

      {block.type === 'columns' && (
        <>
          <Field label="Columns">
            <Select value={String(block.columns.length)} onValueChange={(v) => onPatch(setColumnCount(block, Number(v) || 2))} items={{ '1': '1', '2': '2', '3': '3', '4': '4' }}>
              <SelectTrigger size="sm" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{[1, 2, 3, 4].map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          {block.columns.length === 2 && (
            <Field label="Split" hint="An uneven split renders as an image-beside-text table, which stacks on narrow screens.">
              <Select value={block.ratio} onValueChange={(v) => onPatch({ ratio: v === 'wide-left' || v === 'wide-right' ? v : 'equal' })} items={{ equal: 'Even', 'wide-left': 'Wide + narrow', 'wide-right': 'Narrow + wide' }}>
                <SelectTrigger size="sm" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="equal">Even</SelectItem>
                  <SelectItem value="wide-left">Wide + narrow</SelectItem>
                  <SelectItem value="wide-right">Narrow + wide</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field label="Gap (px)"><Input type="number" min={0} max={48} value={block.gap} onChange={(e) => onPatch({ gap: Number(e.target.value) || 0 })} /></Field>
          <p className="text-xs text-muted-foreground">Dividers and spacers stay outside columns — they are full-width rows in the shared email layout.</p>
        </>
      )}
    </div>
  )
}
