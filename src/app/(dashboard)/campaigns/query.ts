import type { CampaignState } from '@prisma/client'
import { CAMPAIGN_SORTS, type CampaignSort } from '@/lib/campaigns/campaigns'

// Server-only: this module pulls the sort contract out of lib/campaigns/campaigns, which reaches
// prisma. Client components may only `import type` from here.

export const TABS = ['list', 'calendar'] as const
export type Tab = (typeof TABS)[number]

export const STATES: CampaignState[] = ['draft', 'scheduled', 'sending', 'paused', 'sent', 'cancelled']

export const STATE_LABELS: Record<CampaignState, string> = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  sending: 'Sending',
  paused: 'Paused',
  sent: 'Sent',
  cancelled: 'Cancelled',
}

/** Every campaign in this app is a one-off regular email, so the pill has a single real type. */
export const TYPES = ['regular'] as const
export type CampaignType = (typeof TYPES)[number]
export const TYPE_LABELS: Record<CampaignType, string> = { regular: 'Regular email' }

export const SORT_LABELS: Record<CampaignSort, string> = {
  edited: 'Last edited',
  created: 'Newest first',
  oldest: 'Oldest first',
  name_asc: 'Name A–Z',
  name_desc: 'Name Z–A',
}

export type Status = CampaignState | 'archived'

export type CampaignQuery = {
  tab: Tab
  q: string
  /** A state, 'archived', or '' for any status. Serialised as the older ?state= / ?archived=1 pair. */
  status: Status | ''
  type: CampaignType | ''
  /** Raw ?folder=: '' any folder, 'unfiled' the unfiled ones, anything else a folder id. */
  folder: string
  sort: CampaignSort
  page: number
  /** ?month=YYYY-MM for the calendar tab; '' means the current month. */
  month: string
}

export type RawQuery = Record<string, string | string[] | undefined>

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''))

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

export function parseQuery(raw: RawQuery): CampaignQuery {
  const tab = one(raw.tab)
  const state = one(raw.state)
  const type = one(raw.type)
  const sort = one(raw.sort)
  const month = one(raw.month)
  const page = Number(one(raw.page))
  return {
    tab: TABS.includes(tab as Tab) ? (tab as Tab) : 'list',
    q: one(raw.q).trim().slice(0, 200),
    // Archived is its own status in the UI but its own flag in the URL, and it wins: an archived
    // draft is listed under Archived, never under Draft.
    status: one(raw.archived) === '1' ? 'archived' : STATES.includes(state as CampaignState) ? (state as CampaignState) : '',
    type: TYPES.includes(type as CampaignType) ? (type as CampaignType) : '',
    folder: one(raw.folder),
    sort: CAMPAIGN_SORTS.includes(sort as CampaignSort) ? (sort as CampaignSort) : 'edited',
    page: Number.isFinite(page) && page >= 1 ? Math.trunc(page) : 1,
    month: MONTH.test(month) ? month : '',
  }
}

/** What an untouched /campaigns renders — also the shape loading.tsx has to assume. */
export const DEFAULT_QUERY = parseQuery({})

export const stateOf = (q: CampaignQuery): CampaignState | undefined => (q.status === 'archived' || q.status === '' ? undefined : q.status)
export const archivedOf = (q: CampaignQuery): boolean => q.status === 'archived'

/** `folderId` as the campaign queries want it: undefined any folder, null unfiled, string that folder. */
export function folderIdOf(folder: string): string | null | undefined {
  return folder === '' ? undefined : folder === 'unfiled' ? null : folder
}

function toParams(q: CampaignQuery): URLSearchParams {
  const params = new URLSearchParams()
  if (q.tab !== DEFAULT_QUERY.tab) params.set('tab', q.tab)
  if (q.q) params.set('q', q.q)
  // Kept as two params so links written before the status pill existed still resolve.
  if (q.status === 'archived') params.set('archived', '1')
  else if (q.status) params.set('state', q.status)
  if (q.type) params.set('type', q.type)
  if (q.folder) params.set('folder', q.folder)
  if (q.sort !== DEFAULT_QUERY.sort) params.set('sort', q.sort)
  if (q.page > 1) params.set('page', String(q.page))
  if (q.month) params.set('month', q.month)
  return params
}

/**
 * Every control is a link or a GET form, so the list is shareable and server-rendered. Changing
 * anything other than the page resets to page 1: narrowing a filter while on page 4 would
 * otherwise land on a page that no longer exists.
 */
export function campaignsHref(current: CampaignQuery, patch: Partial<CampaignQuery> = {}): string {
  const qs = toParams({ ...current, ...patch, page: patch.page ?? 1 }).toString()
  return qs ? `/campaigns?${qs}` : '/campaigns'
}

/** The filters as a flat record, for consumers that build their own query string. */
export function queryRecord(q: CampaignQuery, patch: Partial<CampaignQuery> = {}): Record<string, string> {
  return Object.fromEntries(toParams({ ...q, ...patch, page: patch.page ?? 1 }))
}
