import type { AssetKind } from '@prisma/client'
import { PER_PAGE, SORTS, type Sort } from '@/lib/content/assets'

// Server-only: this module pulls in lib/content/assets for the sort and page-size contracts,
// which reaches prisma. Client components may only `import type` from here.

export const SOURCES = ['uploads', 'products', 'instagram', 'giphy', 'logo', 'canva'] as const
export type Source = (typeof SOURCES)[number]

export const VIEWS = ['list', 'grid'] as const
export type View = (typeof VIEWS)[number]

export const KINDS = ['image', 'document'] as const satisfies readonly AssetKind[]

export const SORT_LABELS: Record<Sort, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  name_asc: 'Name A–Z',
  name_desc: 'Name Z–A',
  largest: 'Largest first',
  smallest: 'Smallest first',
}

export const KIND_LABELS: Record<AssetKind, string> = { image: 'Images', document: 'Documents' }

export type ContentQuery = {
  source: Source
  q: string
  /** Raw ?folder=: '' every folder, 'unfiled' the unfiled ones, anything else a folder id. */
  folder: string
  kind: AssetKind | ''
  sort: Sort
  page: number
  per: number
  view: View
}

export type RawQuery = Record<string, string | string[] | undefined>

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''))

export function parseQuery(raw: RawQuery): ContentQuery {
  const source = one(raw.source)
  const kind = one(raw.kind)
  const sort = one(raw.sort)
  const view = one(raw.view)
  const page = Number(one(raw.page))
  const per = Number(one(raw.per))
  return {
    source: SOURCES.includes(source as Source) ? (source as Source) : 'uploads',
    q: one(raw.q).trim().slice(0, 200),
    folder: one(raw.folder),
    kind: KINDS.includes(kind as AssetKind) ? (kind as AssetKind) : '',
    sort: SORTS.includes(sort as Sort) ? (sort as Sort) : 'newest',
    page: Number.isFinite(page) && page >= 1 ? Math.trunc(page) : 1,
    per: PER_PAGE.includes(per as (typeof PER_PAGE)[number]) ? per : PER_PAGE[0],
    view: VIEWS.includes(view as View) ? (view as View) : 'list',
  }
}

/** What an untouched /content renders — also the shape loading.tsx has to assume. */
export const DEFAULT_QUERY = parseQuery({})

/** `folderId` as listAssets wants it: undefined every folder, null unfiled only, string that folder. */
export function folderIdOf(folder: string): string | null | undefined {
  return folder === '' ? undefined : folder === 'unfiled' ? null : folder
}

/**
 * Every control is a link or a GET form, so the whole studio is shareable and server-rendered.
 * Changing anything other than the page resets to page 1: narrowing a search while on page 4
 * would otherwise land on a page that no longer exists.
 */
export function contentHref(current: ContentQuery, patch: Partial<ContentQuery> = {}): string {
  const next: ContentQuery = { ...current, ...patch, page: patch.page ?? 1 }
  const params = new URLSearchParams()
  if (next.source !== DEFAULT_QUERY.source) params.set('source', next.source)
  if (next.q) params.set('q', next.q)
  if (next.folder) params.set('folder', next.folder)
  if (next.kind) params.set('kind', next.kind)
  if (next.sort !== DEFAULT_QUERY.sort) params.set('sort', next.sort)
  if (next.page > 1) params.set('page', String(next.page))
  if (next.per !== DEFAULT_QUERY.per) params.set('per', String(next.per))
  if (next.view !== DEFAULT_QUERY.view) params.set('view', next.view)
  const qs = params.toString()
  return qs ? `/content?${qs}` : '/content'
}
