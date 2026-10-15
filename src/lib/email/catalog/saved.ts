import { prisma } from '@/lib/db/prisma'
import { slugify } from '@/lib/contacts/lists'
import { listTemplates, SLUG_PATTERN } from '@/lib/email/templates'

/**
 * Org-scoped helpers for the saved-templates list. `listTemplates` returns everything an org has,
 * so search, sort and paging happen here rather than as a second query — and none of it touches
 * lib/email/templates.ts, which owns the versioned write path.
 */
export type SavedTemplate = Awaited<ReturnType<typeof listTemplates>>[number]

export const SAVED_SORTS = ['newest', 'oldest', 'name-asc', 'name-desc'] as const
export type SavedSort = (typeof SAVED_SORTS)[number]
export const SAVED_SORT_LABELS: Record<SavedSort, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  'name-asc': 'Name A–Z',
  'name-desc': 'Name Z–A',
}

export const SAVED_PER_PAGE = [10, 25, 50] as const
export type SavedPerPage = (typeof SAVED_PER_PAGE)[number]

export type SavedQuery = { q: string; sort: SavedSort; page: number; per: SavedPerPage }
export type SavedPage = { items: SavedTemplate[]; total: number; page: number; pages: number; per: SavedPerPage }

function compare(sort: SavedSort) {
  return (a: SavedTemplate, b: SavedTemplate): number => {
    if (sort === 'name-asc') return a.name.localeCompare(b.name)
    if (sort === 'name-desc') return b.name.localeCompare(a.name)
    const diff = a.updatedAt.getTime() - b.updatedAt.getTime()
    return sort === 'oldest' ? diff : -diff
  }
}

export function pageSaved(all: SavedTemplate[], { q, sort, page, per }: SavedQuery): SavedPage {
  const needle = q.trim().toLowerCase()
  const matched = needle ? all.filter((t) => `${t.name} ${t.slug} ${t.currentVersion?.subject ?? ''}`.toLowerCase().includes(needle)) : all
  const sorted = [...matched].sort(compare(sort))
  const pages = Math.max(1, Math.ceil(sorted.length / per))
  // A search that shrinks the result set below the current page lands on the last real page
  // instead of an empty one.
  const current = Math.min(Math.max(1, page), pages)
  return { items: sorted.slice((current - 1) * per, current * per), total: sorted.length, page: current, pages, per }
}

export async function listSavedTemplates(organizationId: string, query: SavedQuery): Promise<SavedPage> {
  return pageSaved(await listTemplates(organizationId), query)
}

/**
 * Templates attached to campaigns this org has actually sent, most recent send first. Reads
 * Campaign rather than Template so the versioned template access stays in lib/email/templates.ts.
 */
export async function listRecentlySentTemplates(organizationId: string): Promise<SavedTemplate[]> {
  const sends = await prisma.campaign.findMany({
    where: { organizationId, state: 'sent', templateId: { not: null } },
    orderBy: [{ completedAt: 'desc' }, { startedAt: 'desc' }],
    select: { templateId: true },
    take: 100,
  })
  const byId = new Map((await listTemplates(organizationId)).map((t) => [t.id, t]))
  const seen = new Set<string>()
  const items: SavedTemplate[] = []
  for (const { templateId } of sends) {
    if (!templateId || seen.has(templateId)) continue
    seen.add(templateId)
    const template = byId.get(templateId)
    if (template) items.push(template)
  }
  return items
}

function base(name: string): string {
  const slug = slugify(name).slice(0, 60).replace(/-+$/, '')
  return SLUG_PATTERN.test(slug) ? slug : 'template'
}

/**
 * A free slug derived from the name. Cloning the same stock template twice has to work, so a taken
 * slug gets a numeric suffix rather than a `slug_taken` error in the user's face.
 */
export async function uniqueTemplateSlug(organizationId: string, name: string): Promise<string> {
  const taken = new Set((await listTemplates(organizationId)).map((t) => t.slug))
  const root = base(name)
  if (!taken.has(root)) return root
  for (let i = 2; i < 1000; i++) {
    const candidate = `${root}-${i}`
    if (!taken.has(candidate)) return candidate
  }
  return `${root}-${Date.now()}`
}
