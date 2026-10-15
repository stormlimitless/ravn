/**
 * The vocabulary of the built-in template catalog. Pure data — safe to `import type` (or import)
 * from client components, unlike the modules that reach prisma.
 */

export const CATALOG_CATEGORIES = [
  'announce',
  'grow-sms-list',
  'invite-to-event',
  'newsletter',
  'seasonal',
  'sell-products',
  'sell-services',
  'thank-you',
  'transactional',
  'welcome',
] as const
export type CatalogCategory = (typeof CATALOG_CATEGORIES)[number]

export const CATEGORY_LABELS: Record<CatalogCategory, string> = {
  announce: 'Announce',
  'grow-sms-list': 'Grow SMS list',
  'invite-to-event': 'Invite to event',
  newsletter: 'Newsletter',
  seasonal: 'Seasonal',
  'sell-products': 'Sell products',
  'sell-services': 'Sell services',
  'thank-you': 'Thank you',
  transactional: 'Transactional',
  welcome: 'Welcome',
}

/** What the card's small label reads. Only `email` ships today; the filter is derived from use. */
export const CATALOG_FORMATS = ['email'] as const
export type CatalogFormat = (typeof CATALOG_FORMATS)[number]
export const FORMAT_LABELS: Record<CatalogFormat, string> = { email: 'Email' }

export const CATALOG_TEMPLATE_TYPES = ['basic', 'themed'] as const
export type CatalogTemplateType = (typeof CATALOG_TEMPLATE_TYPES)[number]
export const TEMPLATE_TYPE_LABELS: Record<CatalogTemplateType, string> = { basic: 'Basic', themed: 'Themed' }

export const CATALOG_SORTS = ['recommended', 'name-asc', 'name-desc'] as const
export type CatalogSort = (typeof CATALOG_SORTS)[number]
export const SORT_LABELS: Record<CatalogSort, string> = {
  recommended: 'Recommended',
  'name-asc': 'Name A–Z',
  'name-desc': 'Name Z–A',
}

export type CatalogTemplate = {
  id: string
  name: string
  category: CatalogCategory
  format: CatalogFormat
  templateType: CatalogTemplateType
  subject: string
  preheader: string
  html: string
  text: string
  sampleData: Record<string, unknown>
}
