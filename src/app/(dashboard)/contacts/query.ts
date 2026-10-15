import type { ContactSource, ContactStatus } from '@prisma/client'
import { CONTACT_SORTS, type ContactSort } from '@/lib/contacts/contacts'

// Server-only: this module pulls the sort contract out of lib/contacts/contacts, which reaches
// prisma. Client components may only `import type` from here.

export const STATUSES: ContactStatus[] = ['active', 'unsubscribed', 'bounced', 'complained']

// Mailchimp calls this status "Subscribed", but `active` is what StateBadge prints in every
// other list, and the same word labels an active automation. Matching the badge wins.
export const STATUS_LABELS: Record<ContactStatus, string> = {
  active: 'Active',
  unsubscribed: 'Unsubscribed',
  bounced: 'Bounced',
  complained: 'Complained',
}

/** How the contact got here, phrased the way Mailchimp labels its Source column. */
export const SOURCE_LABELS: Record<ContactSource, string> = {
  import: 'List import from CSV',
  api: 'API',
  manual: 'Admin add',
  form: 'Signup form',
}

export const SORT_LABELS: Record<ContactSort, string> = {
  added: 'Date added',
  oldest: 'Oldest first',
  email_asc: 'Email A–Z',
  email_desc: 'Email Z–A',
  changed: 'Last changed',
}

export type ContactQuery = {
  q: string
  status: ContactStatus | ''
  /** A list slug, or '' for any list. */
  list: string
  tag: string
  sort: ContactSort
  page: number
}

export type RawQuery = Record<string, string | string[] | undefined>

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''))

export function parseQuery(raw: RawQuery): ContactQuery {
  const status = one(raw.status)
  const sort = one(raw.sort)
  const page = Number(one(raw.page))
  return {
    // `search` is the name the filter form used before this page had a query module; both are
    // accepted so links and bookmarks written against the old page still resolve.
    q: (one(raw.q) || one(raw.search)).trim().slice(0, 200),
    status: STATUSES.includes(status as ContactStatus) ? (status as ContactStatus) : '',
    list: one(raw.list).slice(0, 100),
    tag: one(raw.tag).slice(0, 64),
    sort: CONTACT_SORTS.includes(sort as ContactSort) ? (sort as ContactSort) : 'added',
    page: Number.isFinite(page) && page >= 1 ? Math.trunc(page) : 1,
  }
}

/** What an untouched /contacts renders — also the shape loading.tsx has to assume. */
export const DEFAULT_QUERY = parseQuery({})

function toParams(q: ContactQuery): URLSearchParams {
  const params = new URLSearchParams()
  if (q.q) params.set('q', q.q)
  if (q.status) params.set('status', q.status)
  if (q.list) params.set('list', q.list)
  if (q.tag) params.set('tag', q.tag)
  if (q.sort !== DEFAULT_QUERY.sort) params.set('sort', q.sort)
  if (q.page > 1) params.set('page', String(q.page))
  return params
}

/**
 * Every control is a link or a GET form, so the list is shareable and server-rendered. Changing
 * anything other than the page resets to page 1: narrowing a filter while on page 4 would
 * otherwise land on a page that no longer exists.
 */
export function contactsHref(current: ContactQuery, patch: Partial<ContactQuery> = {}): string {
  const qs = toParams({ ...current, ...patch, page: patch.page ?? 1 }).toString()
  return qs ? `/contacts?${qs}` : '/contacts'
}

/** The filters as a flat record, for consumers that build their own query string. */
export function queryRecord(q: ContactQuery, patch: Partial<ContactQuery> = {}): Record<string, string> {
  return Object.fromEntries(toParams({ ...q, ...patch, page: patch.page ?? 1 }))
}
