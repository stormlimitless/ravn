import { CATALOG_CATEGORIES, CATALOG_FORMATS, CATALOG_SORTS, CATALOG_TEMPLATE_TYPES, type CatalogCategory, type CatalogFormat, type CatalogSort, type CatalogTemplateType } from '@/lib/email/catalog'
import { SAVED_PER_PAGE, SAVED_SORTS, type SavedPerPage, type SavedSort } from '@/lib/email/catalog/saved'

// Server-only: lib/email/catalog/saved reaches prisma for the page-size and sort contracts.
// Client components may only `import type` from here.

export type RawQuery = Record<string, string | string[] | undefined>

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''))
const pick = <T extends string>(allowed: readonly T[], value: string, fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback)

/* ------------------------------------------------------------------ /templates (Saved) */

export type SavedQuery = { q: string; sort: SavedSort; page: number; per: SavedPerPage }

export const SAVED_KEYS = ['q', 'sort', 'page', 'per'] as const

export function parseSavedQuery(raw: RawQuery): SavedQuery {
  const page = Number(one(raw.page))
  const per = Number(one(raw.per))
  return {
    q: one(raw.q).trim().slice(0, 200),
    sort: pick(SAVED_SORTS, one(raw.sort), 'newest'),
    page: Number.isFinite(page) && page >= 1 ? Math.trunc(page) : 1,
    per: SAVED_PER_PAGE.includes(per as SavedPerPage) ? (per as SavedPerPage) : SAVED_PER_PAGE[0],
  }
}

export const DEFAULT_SAVED_QUERY = parseSavedQuery({})

/** Every control is a link or a GET form, so the view is shareable. Only paging keeps the page. */
export function savedHref(current: SavedQuery, patch: Partial<SavedQuery> = {}): string {
  const next: SavedQuery = { ...current, ...patch, page: patch.page ?? 1 }
  const params = new URLSearchParams()
  if (next.q) params.set('q', next.q)
  if (next.sort !== DEFAULT_SAVED_QUERY.sort) params.set('sort', next.sort)
  if (next.page > 1) params.set('page', String(next.page))
  if (next.per !== DEFAULT_SAVED_QUERY.per) params.set('per', String(next.per))
  const qs = params.toString()
  return qs ? `/templates?${qs}` : '/templates'
}

/* ------------------------------------------------------------- /templates/new (picker) */

export const PICKER_TABS = ['catalog', 'code'] as const
export type PickerTab = (typeof PICKER_TABS)[number]

/** The left rail: two org-scoped views, then one entry per catalog category. */
export const RAIL_VIEWS = ['all', 'saved', 'recently-sent'] as const
export type RailView = (typeof RAIL_VIEWS)[number]
export type Rail = RailView | CatalogCategory
const RAILS: readonly Rail[] = [...RAIL_VIEWS, ...CATALOG_CATEGORIES]

export type PickerQuery = {
  tab: PickerTab
  rail: Rail
  q: string
  format: CatalogFormat | ''
  type: CatalogTemplateType | ''
  /** ?brand=1 — render the grid and the preview with the org's brand kit applied. */
  brand: boolean
  sort: CatalogSort
  /** Catalog id of the card whose preview dialog is open. */
  preview: string
}

export const PICKER_KEYS = ['tab', 'rail', 'q', 'format', 'type', 'brand', 'sort'] as const

export function parsePickerQuery(raw: RawQuery): PickerQuery {
  const format = one(raw.format)
  const type = one(raw.type)
  return {
    tab: pick(PICKER_TABS, one(raw.tab), 'catalog'),
    rail: pick(RAILS, one(raw.rail), 'all'),
    q: one(raw.q).trim().slice(0, 200),
    format: CATALOG_FORMATS.includes(format as CatalogFormat) ? (format as CatalogFormat) : '',
    type: CATALOG_TEMPLATE_TYPES.includes(type as CatalogTemplateType) ? (type as CatalogTemplateType) : '',
    brand: one(raw.brand) === '1',
    sort: pick(CATALOG_SORTS, one(raw.sort), 'recommended'),
    preview: one(raw.preview).slice(0, 100),
  }
}

export const DEFAULT_PICKER_QUERY = parsePickerQuery({})

export function pickerHref(current: PickerQuery, patch: Partial<PickerQuery> = {}): string {
  // `preview` is never carried: changing a filter closes the dialog rather than previewing a card
  // that the new filter has just removed from the grid.
  const next: PickerQuery = { ...current, preview: '', ...patch }
  const params = new URLSearchParams()
  if (next.tab !== DEFAULT_PICKER_QUERY.tab) params.set('tab', next.tab)
  if (next.rail !== DEFAULT_PICKER_QUERY.rail) params.set('rail', next.rail)
  if (next.q) params.set('q', next.q)
  if (next.format) params.set('format', next.format)
  if (next.type) params.set('type', next.type)
  if (next.brand) params.set('brand', '1')
  if (next.sort !== DEFAULT_PICKER_QUERY.sort) params.set('sort', next.sort)
  if (next.preview) params.set('preview', next.preview)
  const qs = params.toString()
  return qs ? `/templates/new?${qs}` : '/templates/new'
}

/** True when anything is narrowing the catalog — drives whether "Clear all" does something. */
export function pickerIsFiltered(q: PickerQuery): boolean {
  return Boolean(q.q || q.format || q.type || q.rail !== 'all' || q.sort !== DEFAULT_PICKER_QUERY.sort)
}

/** The rail entry treated as a catalog category, or null for the two org-scoped views. */
export function railCategory(rail: Rail): CatalogCategory | null {
  return (RAIL_VIEWS as readonly string[]).includes(rail) ? null : (rail as CatalogCategory)
}
