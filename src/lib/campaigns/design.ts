import { z } from 'zod'
import { assetUrl, safeHref, safeSrc } from './design-urls'
import { escapeAttr, escapeHtml, sanitizeInline, textToInline } from './rich-text'
import {
  button as emailButton,
  columns as emailColumns,
  CONTAINER,
  divider as emailDivider,
  emailDocument,
  image as emailImage,
  link as emailLink,
  mediaObject,
  placeholderImage,
  row,
  spacer as emailSpacer,
} from '@/lib/email/catalog/blocks'
import { DEFAULT_THEME, fontStack, hexColor, type CatalogTheme } from '@/lib/email/catalog/theme'
import { parseBlocksFromHtml, type Block } from './blocks'

/**
 * The visual editor's document: what the designer manipulates, stored in `Campaign.design`.
 *
 * `campaign.html` stays the thing that actually ships — every save re-renders this document into
 * it — so the send pipeline never learns that `design` exists and a campaign written by hand, by
 * the older editor or by a template still sends unchanged.
 *
 * Email HTML is assembled exclusively from the shared catalog primitives (the 600px shell, rows,
 * ghost-table columns, bulletproof buttons). The only markup this file emits itself is the inline
 * text styling the catalog cannot express (per-level fonts, letter spacing, direction) — every
 * value in it has been through `hexColor`, `fontStack` or a numeric clamp first.
 */

export const DESIGN_VERSION = 1

export const ALIGNS = ['left', 'center', 'right'] as const
export type Align = (typeof ALIGNS)[number]

export const DIVIDER_STYLES = ['solid', 'dashed', 'dotted'] as const
export type DividerStyle = (typeof DIVIDER_STYLES)[number]

export const DIRECTIONS = ['ltr', 'rtl'] as const
export type Direction = (typeof DIRECTIONS)[number]

export const TEXT_ROLES = ['p', 'h1', 'h2', 'h3', 'h4'] as const
export type TextRole = (typeof TEXT_ROLES)[number]

export const HEADING_LEVELS = [1, 2, 3, 4] as const
export type HeadingLevel = (typeof HEADING_LEVELS)[number]

export const COLUMN_RATIOS = ['equal', 'wide-left', 'wide-right'] as const
export type ColumnRatio = (typeof COLUMN_RATIOS)[number]

export const SOCIAL_PLATFORMS = ['facebook', 'instagram', 'x', 'linkedin', 'youtube', 'tiktok', 'website'] as const
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number]

export const SOCIAL_LABELS: Record<SocialPlatform, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  x: 'X',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  website: 'Website',
}

/** Columns are laid out by the catalog's ghost-table helper, which divides a fixed 536px of content. */
const COLUMN_CONTENT = 536

// ---------------------------------------------------------------------------- escaping & URLs

/**
 * What a text block renders as: its sanitized inline markup when the canvas has produced any,
 * otherwise the escaped plain text that every document written before inline editing carries.
 */
function richText(block: { html: string; text: string }): string {
  return block.html || textToInline(block.text)
}



export { assetUrl, safeHref, safeSrc } from './design-urls'

// ---------------------------------------------------------------------------- field helpers
// Every leaf accepts an optional `unknown` and narrows it, so a hostile, stale or half-written
// document degrades field by field instead of failing the whole parse.

const field = <T>(normalize: (value: unknown) => T) => z.unknown().optional().transform(normalize)

const str = (max: number, fallback = '') => field((v) => (typeof v === 'string' ? v.slice(0, max) : fallback))
const bool = (fallback: boolean) => field((v) => (typeof v === 'boolean' ? v : fallback))

const int = (min: number, max: number, fallback: number) =>
  field((v) => {
    const n = Number(v)
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : fallback
  })

const dec = (min: number, max: number, fallback: number) =>
  field((v) => {
    const n = Number(v)
    return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n)) * 100) / 100 : fallback
  })

const color = (fallback: string) => field((v) => hexColor(v) ?? fallback)
const optColor = field((v) => hexColor(v))

const oneOf = <T extends string>(values: readonly T[], fallback: T) => field((v) => ((values as readonly unknown[]).includes(v) ? (v as T) : fallback))

const optAlign = field((v) => ((ALIGNS as readonly unknown[]).includes(v) ? (v as Align) : null))

const hrefField = field(safeHref)
const srcField = field(safeSrc)
const optId = field((v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 64) : null))

const levelField = field((v) => {
  const n = Number(v)
  return ((HEADING_LEVELS as readonly number[]).includes(n) ? n : 2) as HeadingLevel
})

/** A font is stored as a bare family name; `fontStack` turns it into CSS at render time. */
const fontField = field((v) => {
  if (typeof v !== 'string') return null
  const clean = v.replace(/[^A-Za-z0-9 -]/g, '').replace(/\s+/g, ' ').trim().slice(0, 48)
  return clean || null
})

let counter = 0
export function newBlockId(): string {
  counter += 1
  return `d${Date.now().toString(36)}${counter.toString(36)}`
}

const idField = field((v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 64) : newBlockId()))

// ---------------------------------------------------------------------------- styles

export type TextStyle = {
  /** Family name only, never raw CSS. */
  font: string | null
  size: number
  color: string
  bold: boolean
  italic: boolean
  underline: boolean
  align: Align
  lineHeight: number
  letterSpacing: number
  direction: Direction
}

/** What a text role overrides on a narrow screen; `null` is "keep the desktop value". */
export type MobileTextStyle = { size: number | null; lineHeight: number | null }

export type DesignStyles = {
  mobile: Record<TextRole, MobileTextStyle>
  email: { background: string; contentBackground: string; contentWidth: number }
  text: Record<TextRole, TextStyle>
  link: { color: string; underline: boolean }
  button: { background: string; color: string; radius: number; align: Align; fullWidth: boolean; fontSize: number; paddingY: number; paddingX: number }
  divider: { color: string; spacing: number; thickness: number; style: DividerStyle }
}

function textDefaults(size: number, bold: boolean, lineHeight: number, textColor: string): TextStyle {
  return { font: null, size, color: textColor, bold, italic: false, underline: false, align: 'left', lineHeight, letterSpacing: 0, direction: 'ltr' }
}

export const DEFAULT_STYLES: DesignStyles = {
  mobile: Object.fromEntries(TEXT_ROLES.map((role) => [role, { size: null, lineHeight: null }])) as Record<TextRole, MobileTextStyle>,
  email: { background: '#f1efec', contentBackground: '#ffffff', contentWidth: 536 },
  text: {
    p: textDefaults(16, false, 1.6, '#3a3a3a'),
    h1: textDefaults(30, true, 1.2, '#1a1a1a'),
    h2: textDefaults(24, true, 1.25, '#1a1a1a'),
    h3: textDefaults(20, true, 1.3, '#1a1a1a'),
    h4: textDefaults(17, true, 1.35, '#1a1a1a'),
  },
  link: { color: '#007c89', underline: true },
  button: { background: '#007c89', color: '#ffffff', radius: 4, align: 'left', fullWidth: false, fontSize: 15, paddingY: 14, paddingX: 30 },
  divider: { color: '#e2ded8', spacing: 24, thickness: 1, style: 'solid' },
}

function textStyleSchema(fallback: TextStyle) {
  return z
    .object({
      font: fontField,
      size: int(8, 80, fallback.size),
      color: color(fallback.color),
      bold: bool(fallback.bold),
      italic: bool(false),
      underline: bool(false),
      align: oneOf(ALIGNS, fallback.align),
      lineHeight: dec(0.8, 3, fallback.lineHeight),
      letterSpacing: dec(-5, 20, 0),
      direction: oneOf(DIRECTIONS, 'ltr'),
    })
    .catch(fallback)
}

/** `null` means "inherit the desktop value", which is what an untouched mobile field holds. */
const optInt = (min: number, max: number) =>
  field((v) => {
    if (v === null || v === undefined || v === '') return null
    const n = Number(v)
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : null
  })

const optDec = (min: number, max: number) =>
  field((v) => {
    if (v === null || v === undefined || v === '') return null
    const n = Number(v)
    return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n)) * 100) / 100 : null
  })

const MobileTextSchema = z.object({ size: optInt(8, 96), lineHeight: optDec(1, 3) }).catch({ size: null, lineHeight: null })

const StylesSchema = z
  .object({
    mobile: z
      .object(Object.fromEntries(TEXT_ROLES.map((role) => [role, MobileTextSchema])) as Record<TextRole, typeof MobileTextSchema>)
      .catch(DEFAULT_STYLES.mobile),
    email: z
      .object({
        background: color(DEFAULT_STYLES.email.background),
        contentBackground: color(DEFAULT_STYLES.email.contentBackground),
        contentWidth: int(400, CONTAINER, DEFAULT_STYLES.email.contentWidth),
      })
      .catch(DEFAULT_STYLES.email),
    text: z
      .object({
        p: textStyleSchema(DEFAULT_STYLES.text.p),
        h1: textStyleSchema(DEFAULT_STYLES.text.h1),
        h2: textStyleSchema(DEFAULT_STYLES.text.h2),
        h3: textStyleSchema(DEFAULT_STYLES.text.h3),
        h4: textStyleSchema(DEFAULT_STYLES.text.h4),
      })
      .catch(DEFAULT_STYLES.text),
    link: z.object({ color: color(DEFAULT_STYLES.link.color), underline: bool(true) }).catch(DEFAULT_STYLES.link),
    button: z
      .object({
        background: color(DEFAULT_STYLES.button.background),
        color: color(DEFAULT_STYLES.button.color),
        radius: int(0, 32, DEFAULT_STYLES.button.radius),
        align: oneOf(ALIGNS, DEFAULT_STYLES.button.align),
        fontSize: int(10, 28, DEFAULT_STYLES.button.fontSize),
        paddingY: int(4, 40, DEFAULT_STYLES.button.paddingY),
        paddingX: int(6, 80, DEFAULT_STYLES.button.paddingX),
        fullWidth: bool(false),
      })
      .catch(DEFAULT_STYLES.button),
    divider: z
      .object({
        color: color(DEFAULT_STYLES.divider.color),
        spacing: int(0, 96, DEFAULT_STYLES.divider.spacing),
        thickness: int(1, 8, DEFAULT_STYLES.divider.thickness),
        style: oneOf(DIVIDER_STYLES, DEFAULT_STYLES.divider.style),
      })
      .catch(DEFAULT_STYLES.divider),
  })
  .catch(DEFAULT_STYLES)

// ---------------------------------------------------------------------------- blocks

/** Keeps the entries a schema accepts and silently drops the rest, so one bad block is not fatal. */
function keepValid<T>(schema: z.ZodType<T>) {
  return field((value) =>
    (Array.isArray(value) ? value : []).flatMap((raw) => {
      const parsed = schema.safeParse(raw)
      return parsed.success ? [parsed.data] : []
    })
  )
}

const richField = field(sanitizeInline)

/**
 * Mailchimp's "Layout" panel: what a row looks like, as opposed to what the block inside it says.
 * Optional rather than a defaulted field so that a document — or a literal in this file — written
 * before layouts existed stays valid and stays short; absent simply means "the shared styles".
 */
const LayoutSchema = z.object({
  background: optColor,
  paddingTop: int(0, 200, 0),
  paddingBottom: int(0, 200, 0),
  hiddenOn: field((v) => (v === 'mobile' || v === 'desktop' ? v : null)),
})

export type BlockLayout = z.infer<typeof LayoutSchema>

const layoutField = LayoutSchema.optional().catch(undefined)

const HeadingSchema = z.object({ id: idField, type: z.literal('heading'), layout: layoutField, text: str(2000, 'Heading'), html: richField, level: levelField, align: optAlign, color: optColor })
const ParagraphSchema = z.object({ id: idField, type: z.literal('paragraph'), layout: layoutField, text: str(20_000, ''), html: richField, align: optAlign, color: optColor })
const ButtonSchema = z.object({ id: idField, type: z.literal('button'), layout: layoutField, label: str(200, 'Click here'), href: hrefField, align: optAlign, fullWidth: bool(false) })
const DividerSchema = z.object({ id: idField, type: z.literal('divider'), layout: layoutField })
const SpacerSchema = z.object({ id: idField, type: z.literal('spacer'), layout: layoutField, height: int(4, 200, 24) })
const ImageSchema = z.object({ id: idField, type: z.literal('image'), layout: layoutField, assetId: optId, src: srcField, alt: str(400, ''), href: hrefField, width: int(40, CONTAINER, CONTAINER), height: int(0, 4000, 0), align: optAlign, radius: int(0, 48, 0) })
const LogoSchema = z.object({ id: idField, type: z.literal('logo'), layout: layoutField, assetId: optId, src: srcField, alt: str(200, 'Logo'), href: hrefField, width: int(40, CONTAINER, 160), height: int(0, 4000, 0), align: optAlign })
const SocialSchema = z.object({
  id: idField,
  type: z.literal('social'), layout: layoutField,
  align: optAlign,
  links: keepValid(z.object({ platform: oneOf(SOCIAL_PLATFORMS, 'website'), href: hrefField })).transform((rows) => rows.slice(0, 8)),
})
const VideoSchema = z.object({ id: idField, type: z.literal('video'), layout: layoutField, href: hrefField, title: str(300, 'Watch the video'), thumbnailAssetId: optId, thumbnailSrc: srcField, width: int(80, CONTAINER, CONTAINER), align: optAlign })
const CodeSchema = z.object({ id: idField, type: z.literal('code'), layout: layoutField, html: str(500_000, '') })
const SurveySchema = z.object({ id: idField, type: z.literal('survey'), layout: layoutField, surveyId: optId, url: hrefField, label: str(200, 'Take the survey'), intro: str(2000, '') })

/**
 * Columns hold the blocks that render as a fragment. Dividers and spacers are `<tr>`-shaped in the
 * shared catalog, and re-implementing them as divs would mean a second email renderer, so they stay
 * top-level only.
 */
const ColumnLeafSchema = z.discriminatedUnion('type', [HeadingSchema, ParagraphSchema, ButtonSchema, ImageSchema, LogoSchema, SocialSchema, VideoSchema, CodeSchema, SurveySchema])
export type ColumnLeaf = z.infer<typeof ColumnLeafSchema>

const ColumnsSchema = z.object({
  id: idField,
  type: z.literal('columns'), layout: layoutField,
  ratio: oneOf(COLUMN_RATIOS, 'equal'),
  gap: int(0, 48, 24),
  columns: keepValid(z.object({ blocks: keepValid(ColumnLeafSchema) }).catch({ blocks: [] })).transform((cols) => (cols.length === 0 ? [{ blocks: [] }, { blocks: [] }] : cols.slice(0, 4))),
})

const BlockSchema = z.discriminatedUnion('type', [HeadingSchema, ParagraphSchema, ButtonSchema, DividerSchema, SpacerSchema, ImageSchema, LogoSchema, SocialSchema, VideoSchema, CodeSchema, SurveySchema, ColumnsSchema])

export type DesignBlock = z.infer<typeof BlockSchema>
export type DesignBlockType = DesignBlock['type']
export type HeadingBlock = z.infer<typeof HeadingSchema>
export type ImageBlock = z.infer<typeof ImageSchema>
export type LogoBlock = z.infer<typeof LogoSchema>
export type ColumnsBlock = z.infer<typeof ColumnsSchema>
export type SurveyBlock = z.infer<typeof SurveySchema>

export const CampaignDesignSchema = z.object({
  version: z.literal(DESIGN_VERSION),
  styles: StylesSchema,
  blocks: keepValid(BlockSchema),
})

export type CampaignDesign = z.infer<typeof CampaignDesignSchema>

export const BLOCK_LABELS: Record<DesignBlockType, string> = {
  heading: 'Heading',
  paragraph: 'Paragraph',
  button: 'Button',
  divider: 'Divider',
  spacer: 'Spacer',
  image: 'Image',
  logo: 'Logo',
  social: 'Social',
  video: 'Video',
  code: 'Code',
  survey: 'Survey',
  columns: 'Columns',
}

export function blankDesign(blocks: DesignBlock[] = []): CampaignDesign {
  return { version: DESIGN_VERSION, styles: structuredClone(DEFAULT_STYLES), blocks }
}

/** A document with nothing in it, which is what "start from scratch" means. */
export function emptyDesign(): CampaignDesign {
  return { version: DESIGN_VERSION, styles: DEFAULT_STYLES, blocks: [] }
}

/** The same, seeded with blocks — used by the template picker's basic layouts. */
export function withBlocks(blocks: DesignBlock[]): CampaignDesign {
  return { ...emptyDesign(), blocks }
}

export function blankBlock(type: DesignBlockType): DesignBlock {
  const id = newBlockId()
  switch (type) {
    case 'heading':
      return { id, type, text: 'Heading', html: '', level: 2, align: null, color: null }
    case 'paragraph':
      return { id, type, text: 'Write something here.', html: '', align: null, color: null }
    case 'button':
      return { id, type, label: 'Click here', href: '', align: null, fullWidth: false }
    case 'divider':
      return { id, type }
    case 'spacer':
      return { id, type, height: 24 }
    case 'image':
      return { id, type, assetId: null, src: '', alt: '', href: '', width: CONTAINER, height: 0, align: null, radius: 0 }
    case 'logo':
      return { id, type, assetId: null, src: '', alt: 'Logo', href: '', width: 160, height: 0, align: 'center' }
    case 'social':
      return { id, type, align: 'center', links: [{ platform: 'facebook', href: '' }, { platform: 'instagram', href: '' }] }
    case 'video':
      return { id, type, href: '', title: 'Watch the video', thumbnailAssetId: null, thumbnailSrc: '', width: CONTAINER, align: null }
    case 'code':
      return { id, type, html: '<p>Paste your own HTML here.</p>' }
    case 'survey':
      return { id, type, surveyId: null, url: '', label: 'Take the survey', intro: 'We would love your feedback.' }
    case 'columns':
      return { id, type, ratio: 'equal', gap: 24, columns: [{ blocks: [] }, { blocks: [] }] }
  }
}

/** Blank layouts offered under the Add panel's Layouts tab. */
export function layoutBlock(count: 1 | 2 | 3 | 4, ratio: ColumnRatio = 'equal'): DesignBlock {
  if (count === 1) return blankBlock('paragraph')
  return { id: newBlockId(), type: 'columns', ratio: count === 2 ? ratio : 'equal', gap: 24, columns: Array.from({ length: count }, () => ({ blocks: [] as ColumnLeaf[] })) }
}

export function prebuiltLayout(kind: 'image-text' | 'text-text'): DesignBlock {
  const text = (heading: string): ColumnLeaf[] => [
    { id: newBlockId(), type: 'heading', text: heading, html: '', level: 3, align: null, color: null },
    { id: newBlockId(), type: 'paragraph', text: 'Write something here.', html: '', align: null, color: null },
  ]
  if (kind === 'text-text') return { id: newBlockId(), type: 'columns', ratio: 'equal', gap: 24, columns: [{ blocks: text('First') }, { blocks: text('Second') }] }
  return {
    id: newBlockId(),
    type: 'columns',
    ratio: 'wide-right',
    gap: 24,
    columns: [{ blocks: [{ id: newBlockId(), type: 'image', assetId: null, src: '', alt: '', href: '', width: 180, height: 0, align: null, radius: 0 }] }, { blocks: text('Image & text') }],
  }
}

// ---------------------------------------------------------------------------- reading

/**
 * `design` arrives as `Prisma.JsonValue`, which is to say as anything at all. A document from a
 * future version is rejected outright rather than half-rendered — the caller falls back to the
 * stored html, which is always the authoritative content anyway.
 */
export function parseCampaignDesign(value: unknown): CampaignDesign | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  if ((value as { version?: unknown }).version !== DESIGN_VERSION) return null
  const parsed = CampaignDesignSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

export function designFromLegacyBlocks(blocks: Block[]): CampaignDesign {
  return blankDesign(
    blocks.map((block): DesignBlock => {
      const id = block.id || newBlockId()
      switch (block.type) {
        case 'heading':
          return { id, type: 'heading', text: block.text ?? '', html: '', level: ([1, 2, 3].includes(block.level) ? block.level : 2) as HeadingLevel, align: null, color: null }
        case 'paragraph':
          return { id, type: 'paragraph', text: block.text ?? '', html: '', align: null, color: null }
        case 'image':
          return { id, type: 'image', assetId: null, src: safeSrc(block.src), alt: block.alt ?? '', href: safeHref(block.href), width: CONTAINER, height: 0, align: null, radius: 0 }
        case 'button':
          return { id, type: 'button', label: block.label ?? '', href: safeHref(block.href), align: null, fullWidth: false }
        case 'divider':
          return { id, type: 'divider' }
        case 'spacer':
          return { id, type: 'spacer', height: Math.min(200, Math.max(4, Math.trunc(block.height) || 24)) }
      }
    })
  )
}

const BODY_RE = /<body[^>]*>([\s\S]*?)<\/body>/i

function bodyInner(html: string): string {
  const match = html.match(BODY_RE)
  return (match ? match[1] : html).replace(/<!--ravn-blocks:[A-Za-z0-9+/=]+-->/g, '').trim()
}

/**
 * The migration path for a draft that predates `design`. Blocks saved by the old builder round-trip
 * through the base64 marker, so they come back as real blocks; anything else (hand-written html, a
 * copy of a template) becomes a single Code block, which is lossless and still editable.
 */
export function designFromHtml(html: string | null | undefined): CampaignDesign {
  if (!html || !html.trim()) return blankDesign()
  const legacy = parseBlocksFromHtml(html)
  if (legacy) return designFromLegacyBlocks(legacy)
  const body = bodyInner(html)
  return body ? blankDesign([{ id: newBlockId(), type: 'code', html: body.slice(0, 500_000) }]) : blankDesign()
}

/** What the editor opens on: the stored document when it parses, the migrated html when it does not. */
export function readCampaignDesign(design: unknown, html: string | null | undefined): CampaignDesign {
  return parseCampaignDesign(design) ?? designFromHtml(html)
}

// ---------------------------------------------------------------------------- rendering

export type RenderOptions = { title?: string; preheader?: string; baseUrl?: string }

function designTheme(s: DesignStyles): CatalogTheme {
  return {
    ...DEFAULT_THEME,
    accent: s.button.background,
    accentText: s.button.color,
    heading: s.text.h1.color,
    text: s.text.p.color,
    page: s.email.background,
    surface: s.email.contentBackground,
    border: s.divider.color,
    headingFont: fontStack(s.text.h1.font) ?? DEFAULT_THEME.headingFont,
    bodyFont: fontStack(s.text.p.font) ?? DEFAULT_THEME.bodyFont,
    radius: s.button.radius,
  }
}

function inlineText(t: CatalogTheme, s: TextStyle, override: { align: Align | null; color: string | null }, marginBottom: number): string {
  const font = fontStack(s.font) ?? t.bodyFont
  return [
    `margin:0 0 ${marginBottom}px`,
    `font-family:${font}`,
    `font-size:${s.size}px`,
    `line-height:${Math.round(s.size * s.lineHeight)}px`,
    `letter-spacing:${s.letterSpacing}px`,
    `color:${override.color ?? s.color}`,
    `text-align:${override.align ?? s.align}`,
    `direction:${s.direction}`,
    `font-weight:${s.bold ? 'bold' : 'normal'}`,
    `font-style:${s.italic ? 'italic' : 'normal'}`,
    `text-decoration:${s.underline ? 'underline' : 'none'}`,
  ].join(';')
}

type Ctx = { styles: DesignStyles; theme: CatalogTheme; linkTheme: CatalogTheme; baseUrl: string; gutter: number }

function imageSource(ctx: Ctx, block: { assetId: string | null; src: string }, label: string, width: number, height: number): string {
  if (block.assetId) return assetUrl(ctx.baseUrl, block.assetId)
  return block.src || placeholderImage(label, width, height)
}

/** Height is an attribute the catalog image helper insists on; the inline `height:auto` overrides it. */
function imageHeight(width: number, stored: number): number {
  return stored > 0 ? stored : Math.round(width * 0.625)
}

function linkList(ctx: Ctx, links: Array<{ platform: SocialPlatform; href: string }>, align: Align): string {
  const items = links.filter((l) => l.href).map((l) => emailLink(ctx.linkTheme, escapeHtml(SOCIAL_LABELS[l.platform]), escapeAttr(l.href)))
  if (items.length === 0) return ''
  const s = ctx.styles.text.p
  return `<p style="${inlineText(ctx.theme, s, { align, color: null }, 0)}">${items.join(' &nbsp;·&nbsp; ')}</p>`
}

/** The content of one block, with no `<tr>` around it — reusable inside a column cell. */
function blockFragment(block: ColumnLeaf, ctx: Ctx): string {
  const { styles: s, theme: t } = ctx
  switch (block.type) {
    case 'heading': {
      const role = `h${block.level}` as TextRole
      const style = inlineText(t, s.text[role], block, 14)
      return `<h${block.level} class="t-${role}" style="${style}">${richText(block)}</h${block.level}>`
    }
    case 'paragraph': {
      const body = richText(block)
      // A list is block-level: inside a <p> it would close it and lose the paragraph's styling,
      // so copy carrying one is wrapped in a <div> with the same inline style instead.
      const tag = /<(?:ul|ol)\b/i.test(body) ? 'div' : 'p'
      return `<${tag} class="t-p" style="${inlineText(t, s.text.p, block, 16)}">${body}</${tag}>`
    }
    case 'button':
      return emailButton(t, escapeHtml(block.label), escapeAttr(block.href), { align: block.align ?? s.button.align, full: block.fullWidth || s.button.fullWidth, fontSize: s.button.fontSize, paddingY: s.button.paddingY, paddingX: s.button.paddingX })
    case 'image': {
      const height = imageHeight(block.width, block.height)
      const img = emailImage(escapeAttr(imageSource(ctx, block, 'Image', block.width, height)), escapeAttr(block.alt), block.width, height, { radius: block.radius })
      return block.href ? `<a href="${escapeAttr(block.href)}">${img}</a>` : img
    }
    case 'logo': {
      const height = imageHeight(block.width, block.height)
      const img = emailImage(escapeAttr(imageSource(ctx, block, 'Logo', block.width, height)), escapeAttr(block.alt || 'Logo'), block.width, height)
      return block.href ? `<a href="${escapeAttr(block.href)}">${img}</a>` : img
    }
    case 'social':
      return linkList(ctx, block.links, block.align ?? 'center')
    case 'video': {
      // No email client plays video inline, so this is deliberately a thumbnail that links out.
      const height = imageHeight(block.width, 0)
      const src = block.thumbnailAssetId ? assetUrl(ctx.baseUrl, block.thumbnailAssetId) : block.thumbnailSrc || placeholderImage('▶  Play video', block.width, height)
      const img = emailImage(escapeAttr(src), escapeAttr(block.title), block.width, height)
      const thumb = block.href ? `<a href="${escapeAttr(block.href)}">${img}</a>` : img
      const caption = block.href ? `<p style="${inlineText(t, s.text.p, { align: block.align ?? 'center', color: null }, 0)}">${emailLink(ctx.linkTheme, textToInline(block.title), escapeAttr(block.href))}</p>` : ''
      return `${thumb}${caption}`
    }
    case 'code':
      // Raw by definition: the author is writing email HTML on purpose. It is never interpolated
      // into the dashboard as markup — the canvas and the preview both sandbox it in an iframe.
      return block.html
    case 'survey': {
      const intro = block.intro ? `<p style="${inlineText(t, s.text.p, { align: null, color: null }, 12)}">${textToInline(block.intro)}</p>` : ''
      const cta = block.url ? emailButton(t, escapeHtml(block.label), escapeAttr(block.url), { align: s.button.align, fontSize: s.button.fontSize, paddingY: s.button.paddingY, paddingX: s.button.paddingX }) : ''
      return `${intro}${cta}`
    }
  }
}

function columnsRow(block: ColumnsBlock, ctx: Ctx): string {
  const cells = block.columns.map((col) => col.blocks.map((leaf) => blockFragment(leaf, ctx)).join(''))
  // The catalog divides a fixed 536px of content between cells, so narrowing the email further
  // would overflow the Outlook ghost table; columns keep at least that much room.
  const gutter = Math.max(0, Math.round((CONTAINER - Math.max(ctx.styles.email.contentWidth, COLUMN_CONTENT)) / 2))
  const layout = block.layout
  const padding = `${layout?.paddingTop ?? 0}px ${gutter}px ${layout?.paddingBottom ?? 0}px`
  const options = { padding, bg: layout?.background ?? undefined, className: hideClass(layout) }
  if (cells.length === 2 && block.ratio !== 'equal') {
    const reverse = block.ratio === 'wide-left'
    const [a, b] = cells
    return row(mediaObject(reverse ? b : a, reverse ? a : b, { imageWidth: 180, reverse }), options)
  }
  return emailColumns(cells, { ...options, gap: block.gap })
}

/** The row classes that carry a layout's visibility choice; see MEDIA in the catalog's blocks. */
function hideClass(layout: BlockLayout | undefined): string | undefined {
  if (layout?.hiddenOn === 'mobile') return 'hide-sm'
  if (layout?.hiddenOn === 'desktop') return 'hide-lg'
  return undefined
}

function blockRow(block: DesignBlock, ctx: Ctx): string {
  const layout = block.layout
  const padding = `${layout?.paddingTop ?? 0}px ${ctx.gutter}px ${layout?.paddingBottom ?? 0}px`
  switch (block.type) {
    case 'divider':
      return emailDivider(ctx.theme, `${ctx.styles.divider.spacing}px ${ctx.gutter}px`, { thickness: ctx.styles.divider.thickness, style: ctx.styles.divider.style })
    case 'spacer':
      return emailSpacer(block.height)
    case 'columns':
      return columnsRow(block, ctx)
    default: {
      const inner = blockFragment(block, ctx)
      if (!inner) return ''
      const align = 'align' in block ? block.align : null
      return row(inner, {
        padding,
        align: align ?? (block.type === 'button' ? ctx.styles.button.align : 'left'),
        bg: layout?.background ?? undefined,
        className: hideClass(layout),
      })
    }
  }
}

export function renderDesign(design: CampaignDesign, opts: RenderOptions = {}): string {
  const styles = design.styles
  const theme = designTheme(styles)
  const ctx: Ctx = {
    styles,
    theme,
    // Links carry their own colour; the catalog link helper reads it off `accent`.
    linkTheme: { ...theme, accent: styles.link.color },
    baseUrl: (opts.baseUrl ?? '').replace(/\/+$/, ''),
    gutter: Math.max(0, Math.round((CONTAINER - styles.email.contentWidth) / 2)),
  }
  const rows = [emailSpacer(24, styles.email.contentBackground), ...design.blocks.map((block) => blockRow(block, ctx)), emailSpacer(24, styles.email.contentBackground)]
  // The title defaults to empty on purpose: email clients ignore it, and `hasContent` reads the
  // stripped html, where stray title text would make an empty design look designed.
  return emailDocument({
    t: theme,
    title: escapeHtml(opts.title ?? ''),
    preheader: escapeHtml(opts.preheader ?? ''),
    rows: rows.filter(Boolean).join('\n'),
    css: mobileCss(styles),
  })
}

/**
 * The per-role mobile overrides, as a media query. Text is styled inline, which wins over a plain
 * rule, so each declaration has to be `!important` to take effect — the same reason the shared
 * `MEDIA` block in the catalog does it.
 */
function mobileCss(styles: DesignStyles): string {
  const rules = TEXT_ROLES.flatMap((role) => {
    const override = styles.mobile[role]
    const size = override.size ?? styles.text[role].size
    const lineHeight = override.lineHeight ?? styles.text[role].lineHeight
    if (override.size === null && override.lineHeight === null) return []
    return [`.t-${role}{font-size:${size}px!important;line-height:${Math.round(size * lineHeight)}px!important}`]
  })
  return rules.length === 0 ? '' : `@media only screen and (max-width:620px){${rules.join('')}}`
}

/** True when the document would render something a recipient can see. */
export function designHasContent(design: CampaignDesign): boolean {
  const visible = (b: DesignBlock | ColumnLeaf): boolean => {
    switch (b.type) {
      case 'spacer':
        return false
      case 'divider':
      case 'image':
      case 'logo':
      case 'video':
        return true
      case 'columns':
        return b.columns.some((c) => c.blocks.some(visible))
      case 'social':
        return b.links.some((l) => l.href !== '')
      case 'code':
        return b.html.trim() !== ''
      case 'survey':
        return b.url !== '' || b.intro.trim() !== ''
      case 'button':
        return b.label.trim() !== ''
      default:
        return b.text.trim() !== ''
    }
  }
  return design.blocks.some(visible)
}
