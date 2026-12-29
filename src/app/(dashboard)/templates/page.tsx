import Link from 'next/link'
import { format } from 'date-fns'
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, FileText, Search, type LucideIcon } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { requireOrg } from '@/lib/auth/current-user'
import { CATALOG, getCatalogTemplate, renderCatalogHtml } from '@/lib/email/catalog/catalog'
import { listSavedTemplates, SAVED_PER_PAGE, SAVED_SORTS, SAVED_SORT_LABELS, type SavedPage } from '@/lib/email/catalog/saved'
import { formErrorMessage } from '@/lib/form-errors'
import { FilterSelect, type FilterOption } from '@/components/filter-select'
import { previewHtml } from './preview'
import { RowActions } from './row-actions'
import { BulkTemplateToolbar, SelectAllTemplates, SelectTemplate, TemplateSelection } from './selection'
import { TabStrip } from './tab-strip'
import { TemplateThumbnail } from './template-thumbnail'
import { DEFAULT_SAVED_QUERY, parseSavedQuery, SAVED_KEYS, savedHref, type RawQuery, type SavedQuery } from './query'

/** Hidden fields, so a GET submit does not drop the rest of the query. */
function QueryFields({ query, except = [] }: { query: SavedQuery; except?: readonly (typeof SAVED_KEYS)[number][] }) {
  return (
    <>
      {SAVED_KEYS.filter((k) => !except.includes(k) && String(query[k]) !== '' && String(query[k]) !== String(DEFAULT_SAVED_QUERY[k])).map((k) => (
        <input key={k} type="hidden" name={k} value={String(query[k])} />
      ))}
    </>
  )
}

function PageLink({ href, label, icon: Icon, disabled }: { href: string; label: string; icon: LucideIcon; disabled: boolean }) {
  if (disabled) return <Button size="icon-sm" variant="ghost" disabled aria-label={label}><Icon /></Button>
  return (
    <Link href={href} aria-label={label} className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
      <Icon className="size-4" />
    </Link>
  )
}

// A new account has nothing saved; the catalog is the useful next step, so the page shows a taste of it.
const STARTERS = ['monthly-newsletter', 'welcome-first-steps', 'flash-sale', 'event-invitation']

function StarterStrip() {
  const shown = STARTERS.map(getCatalogTemplate).filter((t) => t !== null)
  return (
    <section className="mt-10 space-y-3">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="font-medium">Start from a starter template</h2>
          <p className="text-sm text-muted-foreground">Designed, tested in the big inboxes, and yours to change. Open one to preview it with your brand kit.</p>
        </div>
        <Link href="/templates/new" className="shrink-0 text-sm font-medium text-primary hover:underline">Browse all {CATALOG.length}</Link>
      </div>
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {shown.map((t) => (
          <li key={t.id}>
            <Link href={`/templates/new?preview=${t.id}`} className="group block rounded-lg border bg-background p-2 transition-shadow hover:shadow-md">
              <div className="overflow-hidden rounded border">
                <TemplateThumbnail html={previewHtml({ subject: t.subject, html: renderCatalogHtml(t.id, null) ?? t.html, text: t.text }, t.sampleData)} width={240} height={160} scale={0.4} />
              </div>
              <p className="mt-2 truncate text-sm font-medium group-hover:text-primary">{t.name}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Footer({ query, page }: { query: SavedQuery; page: SavedPage }) {
  const from = page.total === 0 ? 0 : (page.page - 1) * page.per + 1
  const to = Math.min(page.total, page.page * page.per)
  const perOptions: FilterOption[] = SAVED_PER_PAGE.map((p) => ({ value: String(p), label: String(p), href: savedHref(query, { per: p }) }))
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-3 text-xs text-muted-foreground">
      <span>View</span>
      <FilterSelect value={String(page.per)} options={perOptions} label="Templates per page" />
      <span className="tabular-nums">{from} - {to} of {page.total}</span>
      <div className="ml-auto flex items-center gap-1">
        <PageLink href={savedHref(query, { page: 1 })} label="First page" icon={ChevronsLeft} disabled={page.page <= 1} />
        <PageLink href={savedHref(query, { page: page.page - 1 })} label="Previous page" icon={ChevronLeft} disabled={page.page <= 1} />
        <form action="/templates" className="flex items-center gap-1.5">
          <QueryFields query={query} except={['page']} />
          <span>Page</span>
          <Input name="page" defaultValue={String(page.page)} aria-label="Page number" className="h-7 w-12 px-1 text-center text-xs tabular-nums" />
          <span>of <span className="tabular-nums">{page.pages}</span></span>
        </form>
        <PageLink href={savedHref(query, { page: page.page + 1 })} label="Next page" icon={ChevronRight} disabled={page.page >= page.pages} />
        <PageLink href={savedHref(query, { page: page.pages })} label="Last page" icon={ChevronsRight} disabled={page.page >= page.pages} />
      </div>
    </div>
  )
}

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<RawQuery> }) {
  const { org } = await requireOrg()
  const raw = await searchParams
  const query = parseSavedQuery(raw)
  const error = typeof raw.error === 'string' ? raw.error : undefined
  const page = await listSavedTemplates(org.id, query)
  const here = savedHref(query, { page: page.page })
  const slugs = page.items.map((t) => t.slug)
  const sortOptions: FilterOption[] = SAVED_SORTS.map((s) => ({ value: s, label: SAVED_SORT_LABELS[s], href: savedHref(query, { sort: s }) }))

  return (
    <>
      <PageHeader
        title="Templates"
        actions={
          <div className="flex items-center gap-2">
            <Link href="/content" className={buttonVariants({ variant: 'outline' })}>Content Studio</Link>
            <Link href="/templates/new" className={buttonVariants()}>Create Template</Link>
          </div>
        }
      />
      {error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(error)}</AlertDescription></Alert>}
      <TabStrip items={[{ href: '/templates', label: 'Saved', active: true }]} />

      <TemplateSelection>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
            <SelectAllTemplates slugs={slugs} />
            <span className="sr-only">Select all templates on this page</span>
          </label>
          {/* Templates have no folders in the schema yet — an inert control beats a lie. */}
          <FilterSelect value="" options={[]} placeholder="Folder" label="Filter by folder" className="rounded-full px-3" disabled />
          <span className="text-xs text-muted-foreground">Sort by</span>
          <FilterSelect value={query.sort} options={sortOptions} label="Sort by" />
          <form action="/templates" className="relative ml-auto w-full max-w-xs">
            <QueryFields query={query} except={['q', 'page']} />
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input name="q" type="search" defaultValue={query.q} placeholder="Search saved templates" aria-label="Search saved templates" className="h-9 rounded-full pl-9" />
          </form>
        </div>

        <BulkTemplateToolbar back={here} />

        {page.items.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={query.q ? `No saved templates match “${query.q}”.` : 'No saved templates yet.'}
            action={<Link href="/templates/new" className={buttonVariants({ variant: 'outline' })}>Create Template</Link>}
          />
        ) : (
          <ul className="divide-y rounded-lg border">
            {page.items.map((t) => (
              <li key={t.id} className="flex items-center gap-4 px-4 py-3">
                <SelectTemplate slug={t.slug} label={t.name} />
                <div className="shrink-0 overflow-hidden rounded border">
                  <TemplateThumbnail html={t.currentVersion ? previewHtml({ subject: t.currentVersion.subject, html: t.currentVersion.html }, {}) : null} width={96} height={64} scale={0.16} />
                </div>
                <div className="min-w-0 flex-1">
                  <Link href={`/templates/${t.slug}`} className="truncate text-sm font-semibold text-teal-700 hover:underline dark:text-teal-400">{t.name}</Link>
                  {/* The schema has no editor relation, so the row states when, not who. */}
                  <p className="truncate text-xs text-muted-foreground tabular-nums">Last edited on {format(t.updatedAt, "MMM d, yyyy 'at' HH:mm")}</p>
                  <p className="truncate text-xs text-muted-foreground"><code>{t.slug}</code> · v{t.currentVersion?.version ?? 1}</p>
                </div>
                <RowActions slug={t.slug} name={t.name} back={here} />
              </li>
            ))}
          </ul>
        )}
      </TemplateSelection>

      <Footer query={query} page={page} />
      {page.total < 4 && !query.q && <StarterStrip />}
    </>
  )
}
