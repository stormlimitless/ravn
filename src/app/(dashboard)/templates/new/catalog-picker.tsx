import Link from 'next/link'
import { Blocks, FileText, Palette, Plus, Search } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import {
  CATALOG,
  CATEGORY_LABELS,
  CATALOG_FORMATS_IN_USE,
  CATALOG_SORTS,
  CATALOG_TYPES_IN_USE,
  countByCategory,
  FORMAT_LABELS,
  filterCatalog,
  getCatalogTemplate,
  renderCatalogHtml,
  SORT_LABELS,
  TEMPLATE_TYPE_LABELS,
  type CatalogTemplate,
} from '@/lib/email/catalog'
import { BRAND_HINTS, loadBrandTheme } from '@/lib/email/catalog/brand-kit'
import { listRecentlySentTemplates, pageSaved, type SavedTemplate } from '@/lib/email/catalog/saved'
import { listTemplates } from '@/lib/email/templates'
import { FilterSelect, type FilterOption } from '@/components/filter-select'
import { previewHtml } from '../preview'
import { TemplateThumbnail } from '../template-thumbnail'
import { pickerHref, pickerIsFiltered, railCategory, PICKER_KEYS, RAIL_VIEWS, type PickerQuery, type Rail } from '../query'
import { TemplatePreviewDialog } from './preview-dialog'
import { createDesignTemplateAction } from '../actions'

const RAIL_VIEW_LABELS: Record<(typeof RAIL_VIEWS)[number], string> = { all: 'All', saved: 'Saved', 'recently-sent': 'Recently sent' }

function QueryFields({ query, except = [] }: { query: PickerQuery; except?: readonly (typeof PICKER_KEYS)[number][] }) {
  return (
    <>
      {PICKER_KEYS.filter((k) => !except.includes(k) && query[k] !== '' && query[k] !== false).map((k) => (
        <input key={k} type="hidden" name={k} value={k === 'brand' ? '1' : String(query[k])} />
      ))}
    </>
  )
}

function RailLink({ href, label, count, active }: { href: string; label: string; count: number; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn('flex items-center gap-2 rounded-md px-2.5 py-2 text-sm whitespace-nowrap', active ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:bg-muted/60')}
    >
      <span className="md:min-w-0 md:flex-1 md:truncate">{label}</span>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{count}</span>
    </Link>
  )
}

function TemplateCard({ href, html, name, label }: { href: string; html: string | null; name: string; label: string }) {
  return (
    <li>
      <Link href={href} className="group block rounded-lg border bg-background p-2 transition-shadow hover:shadow-md">
        <div className="overflow-hidden rounded bg-white">
          <TemplateThumbnail html={html} width={236} height={180} scale={0.4} />
        </div>
        <p className="mt-2 truncate text-sm font-medium group-hover:underline" title={name}>{name}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </Link>
    </li>
  )
}

function ScratchCard({ href }: { href: string }) {
  return (
    <li>
      <Link href={href} className="group block rounded-lg border bg-background p-2 transition-shadow hover:shadow-md">
        <div className="flex h-[180px] w-full max-w-[236px] flex-col items-center justify-center gap-2 rounded border border-dashed bg-muted/40 text-muted-foreground">
          <Plus className="size-6" />
          <span className="text-xs">Blank HTML</span>
        </div>
        <p className="mt-2 truncate text-sm font-medium group-hover:underline">Write your own HTML</p>
        <p className="text-xs text-muted-foreground">Code</p>
      </Link>
    </li>
  )
}

function BlankDesignCard() {
  return (
    <li>
      <form action={createDesignTemplateAction} className="h-full">
        <button type="submit" className="group block h-full w-full rounded-lg border bg-background p-2 text-left transition-shadow hover:shadow-md">
          <div className="flex h-[180px] w-full max-w-[236px] flex-col items-center justify-center gap-2 rounded border border-dashed border-primary/40 bg-primary/5 text-primary">
            <Blocks className="size-6" />
            <span className="text-xs">Drag and drop</span>
          </div>
          <p className="mt-2 truncate text-sm font-medium group-hover:underline">Blank design</p>
          <p className="text-xs text-muted-foreground">Builder</p>
        </button>
      </form>
    </li>
  )
}

/** The catalog tab: rail, search, filters, Apply Brand Kit and the card grid. */
export async function CatalogPicker({ orgId, query }: { orgId: string; query: PickerQuery }) {
  const category = railCategory(query.rail)
  const [brand, savedAll, recentAll] = await Promise.all([loadBrandTheme(orgId), listTemplates(orgId), listRecentlySentTemplates(orgId)])
  const branded = query.brand && brand.applied
  const overrides = branded ? brand.overrides : null

  // "Saved" and "Recently sent" list the org's own templates; every other rail entry lists the
  // built-in catalog.
  const needle = query.q.trim().toLowerCase()
  const savedItems: SavedTemplate[] =
    query.rail === 'saved'
      ? pageSaved(savedAll, { q: query.q, sort: 'newest', page: 1, per: 50 }).items
      : query.rail === 'recently-sent'
        ? recentAll.filter((t) => !needle || t.name.toLowerCase().includes(needle))
        : []
  const catalogItems: CatalogTemplate[] =
    query.rail === 'saved' || query.rail === 'recently-sent' ? [] : filterCatalog({ category, q: query.q, format: query.format, templateType: query.type, sort: query.sort })
  const count = catalogItems.length + savedItems.length

  const perCategory = countByCategory()
  const formatOptions: FilterOption[] = [{ value: '', label: 'All', href: pickerHref(query, { format: '' }) }, ...CATALOG_FORMATS_IN_USE.map((f) => ({ value: f, label: FORMAT_LABELS[f], href: pickerHref(query, { format: f }) }))]
  const typeOptions: FilterOption[] = [{ value: '', label: 'All', href: pickerHref(query, { type: '' }) }, ...CATALOG_TYPES_IN_USE.map((v) => ({ value: v, label: TEMPLATE_TYPE_LABELS[v], href: pickerHref(query, { type: v }) }))]
  const sortOptions: FilterOption[] = CATALOG_SORTS.map((s) => ({ value: s, label: SORT_LABELS[s], href: pickerHref(query, { sort: s }) }))

  const rails: Array<{ rail: Rail; label: string; count: number }> = [
    { rail: 'all', label: RAIL_VIEW_LABELS.all, count: CATALOG.length },
    { rail: 'saved', label: RAIL_VIEW_LABELS.saved, count: savedAll.length },
    { rail: 'recently-sent', label: RAIL_VIEW_LABELS['recently-sent'], count: recentAll.length },
    ...Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ rail: value as Rail, label, count: perCategory[value as keyof typeof perCategory] ?? 0 })),
  ]

  const preview = query.preview ? getCatalogTemplate(query.preview) : null

  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
      <nav aria-label="Template categories" className="-mx-1 overflow-x-auto px-1 md:mx-0 md:w-52 md:shrink-0 md:px-0">
        <div className="flex gap-1 md:flex-col md:gap-0.5">
          {rails.map((r) => (
            <RailLink key={r.rail} href={pickerHref(query, { rail: r.rail })} label={r.label} count={r.count} active={query.rail === r.rail} />
          ))}
        </div>
      </nav>

      <div className="min-w-0 flex-1">
        <form action="/templates/new" className="relative mb-3 max-w-md">
          <QueryFields query={query} except={['q']} />
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" type="search" defaultValue={query.q} placeholder="Search templates" aria-label="Search templates" className="h-9 rounded-full pl-9" />
        </form>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Format</span>
          <FilterSelect value={query.format} options={formatOptions} placeholder="All" label="Filter by format" className="rounded-full px-3" />
          <span className="text-xs text-muted-foreground">Template type</span>
          <FilterSelect value={query.type} options={typeOptions} placeholder="All" label="Filter by template type" className="rounded-full px-3" />
          {/* Format and template type are the only axes the catalog has, so there is no panel. */}
          <Button variant="outline" size="sm" disabled title="Format and template type are the only filters today.">All filters</Button>
          {pickerIsFiltered(query) && <Link href={pickerHref(query, { rail: 'all', q: '', format: '', type: '', sort: 'recommended' })} className="text-xs underline">Clear all</Link>}
          <span className="text-xs text-muted-foreground tabular-nums">{count} {count === 1 ? 'template' : 'templates'}</span>
          <span className="ml-auto text-xs text-muted-foreground">Sort by:</span>
          <FilterSelect value={query.sort} options={sortOptions} label="Sort templates" />
        </div>

        <div className="mb-5 flex flex-wrap items-center gap-2">
          {brand.applied ? (
            <Button render={<Link href={pickerHref(query, { brand: !query.brand })} />} nativeButton={false} variant={query.brand ? 'default' : 'outline'} size="sm" aria-pressed={query.brand}>
              <Palette />{query.brand ? 'Brand Kit applied' : 'Apply Brand Kit'}
            </Button>
          ) : (
            <>
              <Button variant="outline" size="sm" disabled><Palette />Apply Brand Kit</Button>
              <p className="text-xs text-muted-foreground">
                {BRAND_HINTS[brand.reason]} <Link href="/brand-kit" className="underline">Open brand kit</Link>
              </p>
            </>
          )}
        </div>

        {count === 0 ? (
          <EmptyState
            icon={FileText}
            title={
              query.q
                ? `No templates match “${query.q}”.`
                : query.rail === 'recently-sent'
                  ? 'No template has been used in a sent campaign yet.'
                  : query.rail === 'saved'
                    ? 'No saved templates yet. Pick a stock template to start one.'
                    : 'No templates match these filters.'
            }
          />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3 2xl:grid-cols-5">
            {/* First card on an unnarrowed "All", the way Mailchimp leads with the blank option. */}
            {query.rail === 'all' && !query.q && !query.format && !query.type && (
              <>
                <BlankDesignCard />
                <ScratchCard href={pickerHref(query, { tab: 'code' })} />
              </>
            )}
            {savedItems.map((t) => (
              <TemplateCard
                key={t.id}
                href={`/templates/${t.slug}`}
                html={t.currentVersion ? previewHtml({ subject: t.currentVersion.subject, html: t.currentVersion.html }, {}) : null}
                name={t.name}
                label="Email"
              />
            ))}
            {catalogItems.map((entry) => (
              <TemplateCard
                key={entry.id}
                href={pickerHref(query, { preview: entry.id })}
                html={previewHtml({ subject: entry.subject, html: renderCatalogHtml(entry.id, overrides) ?? entry.html, text: entry.text }, entry.sampleData)}
                name={entry.name}
                label={FORMAT_LABELS[entry.format]}
              />
            ))}
          </ul>
        )}

        {preview && (
          <TemplatePreviewDialog
            id={preview.id}
            name={preview.name}
            subject={preview.subject}
            html={previewHtml({ subject: preview.subject, html: renderCatalogHtml(preview.id, overrides) ?? preview.html, text: preview.text }, preview.sampleData)}
            branded={Boolean(branded)}
            closeHref={pickerHref(query)}
            back={pickerHref(query, { preview: preview.id })}
          />
        )}
      </div>
    </div>
  )
}
