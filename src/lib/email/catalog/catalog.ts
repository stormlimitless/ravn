import { emailDocument } from './blocks'
import { CATALOG_DEFINITIONS, type CatalogDefinition } from './definitions'
import { theme, type CatalogTheme } from './theme'
import { CATALOG_SORTS, type CatalogFormat, type CatalogSort, type CatalogTemplate, type CatalogTemplateType, type CatalogCategory } from './types'

function build(definition: CatalogDefinition, overrides?: Partial<CatalogTheme>): string {
  const t: CatalogTheme = theme({ ...definition.overrides, ...overrides })
  return emailDocument({ t, title: definition.name, preheader: definition.preheader, rows: definition.rows(t) })
}

function toTemplate(d: CatalogDefinition): CatalogTemplate {
  return {
    id: d.id,
    name: d.name,
    category: d.category,
    format: 'email',
    templateType: d.templateType,
    subject: d.subject,
    preheader: d.preheader,
    html: build(d),
    text: d.text,
    sampleData: d.sampleData,
  }
}

/** Declaration order is the "Recommended" order. */
export const CATALOG: CatalogTemplate[] = CATALOG_DEFINITIONS.map(toTemplate)

const BY_ID = new Map(CATALOG_DEFINITIONS.map((d) => [d.id, d]))

export function getCatalogTemplate(id: string): CatalogTemplate | null {
  const definition = BY_ID.get(id)
  return definition ? toTemplate(definition) : null
}

/**
 * The same template rendered against a different theme — this is all "Apply Brand Kit" does, so a
 * branded template is generated from the same source as the unbranded one rather than patched.
 */
export function renderCatalogHtml(id: string, overrides: Partial<CatalogTheme> | null): string | null {
  const definition = BY_ID.get(id)
  if (!definition) return null
  return build(definition, overrides ?? undefined)
}

/** Formats and types actually present, so the filters never offer a dead option. */
export const CATALOG_FORMATS_IN_USE: CatalogFormat[] = [...new Set(CATALOG.map((c) => c.format))]
export const CATALOG_TYPES_IN_USE: CatalogTemplateType[] = [...new Set(CATALOG.map((c) => c.templateType))]

export function countByCategory(): Record<CatalogCategory, number> {
  const counts = {} as Record<CatalogCategory, number>
  for (const entry of CATALOG) counts[entry.category] = (counts[entry.category] ?? 0) + 1
  return counts
}

export type CatalogFilter = {
  category?: CatalogCategory | null
  q?: string
  format?: CatalogFormat | ''
  templateType?: CatalogTemplateType | ''
  sort?: CatalogSort
}

function matches(entry: CatalogTemplate, needle: string): boolean {
  return `${entry.name} ${entry.subject} ${entry.preheader} ${entry.category}`.toLowerCase().includes(needle)
}

export function filterCatalog({ category, q, format, templateType, sort = 'recommended' }: CatalogFilter = {}): CatalogTemplate[] {
  const needle = (q ?? '').trim().toLowerCase()
  const items = CATALOG.filter(
    (entry) =>
      (!category || entry.category === category) &&
      (!format || entry.format === format) &&
      (!templateType || entry.templateType === templateType) &&
      (!needle || matches(entry, needle)),
  )
  if (sort === 'name-asc') return [...items].sort((a, b) => a.name.localeCompare(b.name))
  if (sort === 'name-desc') return [...items].sort((a, b) => b.name.localeCompare(a.name))
  return items
}

export function isCatalogSort(value: string): value is CatalogSort {
  return (CATALOG_SORTS as readonly string[]).includes(value)
}
