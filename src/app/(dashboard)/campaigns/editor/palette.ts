import {
  AlignLeft,
  Code2,
  Columns2,
  Columns3,
  Columns4,
  Image as ImageIcon,
  LayoutPanelTop,
  ListChecks,
  type LucideIcon,
  Minus,
  MousePointerClick,
  MoveVertical,
  PanelsTopLeft,
  Rows3,
  Share2,
  Sparkles,
  Square,
  Star,
  Store,
  Type,
  Video,
  Wand2,
} from 'lucide-react'
import type { ColumnRatio, DesignBlockType } from '@/lib/campaigns/design'

export type ContentTile = { type: DesignBlockType; label: string; icon: LucideIcon }

/** The blocks this app can render honestly, in Mailchimp's palette order. */
export const CONTENT_TILES: ContentTile[] = [
  { type: 'heading', label: 'Heading', icon: Type },
  { type: 'paragraph', label: 'Paragraph', icon: AlignLeft },
  { type: 'button', label: 'Button', icon: MousePointerClick },
  { type: 'image', label: 'Image', icon: ImageIcon },
  { type: 'divider', label: 'Divider', icon: Minus },
  { type: 'spacer', label: 'Spacer', icon: MoveVertical },
  { type: 'logo', label: 'Logo', icon: Square },
  { type: 'social', label: 'Social', icon: Share2 },
  { type: 'video', label: 'Video', icon: Video },
  { type: 'survey', label: 'Survey', icon: ListChecks },
  { type: 'code', label: 'Code', icon: Code2 },
  { type: 'columns', label: 'Columns', icon: Columns2 },
]

/**
 * Blocks Mailchimp ships that this app has no honest implementation for. They are listed with the
 * reason, collapsed under the palette, so the gap is visible instead of looking like an oversight —
 * and never rendered as a block that invents products or copy.
 */
export const UNAVAILABLE_TILES: Array<{ label: string; icon: LucideIcon; reason: string }> = [
  { label: 'Creative Assistant', icon: Wand2, reason: 'Needs an image-generation service ravn is not connected to.' },
  { label: 'Apps', icon: LayoutPanelTop, reason: 'No third-party app integrations yet.' },
  { label: 'Product', icon: Store, reason: 'Needs a connected store catalog.' },
  { label: 'Product rec', icon: Sparkles, reason: 'Needs store data and a recommendation model.' },
  { label: 'Review product', icon: Star, reason: 'Needs a connected store and its reviews.' },
]

export type LayoutTile = { id: string; label: string; count: 1 | 2 | 3 | 4; ratio: ColumnRatio; icon: LucideIcon }

export const BLANK_LAYOUTS: LayoutTile[] = [
  { id: 'one', label: '1 column', count: 1, ratio: 'equal', icon: Rows3 },
  { id: 'two', label: '2 columns', count: 2, ratio: 'equal', icon: Columns2 },
  { id: 'three', label: '3 columns', count: 3, ratio: 'equal', icon: Columns3 },
  { id: 'four', label: '4 columns', count: 4, ratio: 'equal', icon: Columns4 },
  { id: 'narrow-wide', label: 'Narrow + wide', count: 2, ratio: 'wide-right', icon: PanelsTopLeft },
  { id: 'wide-narrow', label: 'Wide + narrow', count: 2, ratio: 'wide-left', icon: PanelsTopLeft },
]

export const PREBUILT_LAYOUTS: Array<{ id: 'image-text' | 'text-text'; label: string; icon: LucideIcon }> = [
  { id: 'image-text', label: 'Image & Text', icon: ImageIcon },
  { id: 'text-text', label: 'Text & Text', icon: AlignLeft },
]

export const CONTENT_ICONS: Record<DesignBlockType, LucideIcon> = Object.fromEntries(CONTENT_TILES.map((t) => [t.type, t.icon])) as Record<DesignBlockType, LucideIcon>
