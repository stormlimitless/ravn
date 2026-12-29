import Link from 'next/link'
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, FileText, Hexagon, ImageIcon, LayoutGrid, List, type LucideIcon } from 'lucide-react'
import type { Asset } from '@prisma/client'
import { EmptyState } from '@/components/empty-state'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getAsset, listAssetFolders, listAssets, PER_PAGE, SORTS, type AssetPage, type FolderWithCount } from '@/lib/content/assets'
import { prisma } from '@/lib/db/prisma'
import { cn } from '@/lib/utils'
import { SelectAllRows, SelectionProvider, SelectRow } from '@/components/selection'
import { QueryFields } from './chrome'
import { ManageFoldersDialog, RenameAssetDialog } from './dialogs'
import { FilterSelect, type FilterOption } from '@/components/filter-select'
import { contentHref, DEFAULT_QUERY, folderIdOf, KIND_LABELS, KINDS, SORT_LABELS, type ContentQuery } from './query'
import { BulkAssetToolbar } from './selection'

/** Mailchimp's own style: lower-case unit, one decimal. */
function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}b`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}kb`
  return `${(bytes / 1024 / 1024).toFixed(1)}mb`
}

function metaLine(asset: Asset, uploader: string | undefined): string {
  return [
    asset.createdAt.toLocaleString(),
    // Omitted entirely for SVGs, PDFs and anything else without a readable header.
    asset.width && asset.height ? `${asset.width} x ${asset.height} px` : null,
    humanSize(asset.bytes),
    uploader,
  ]
    .filter(Boolean)
    .join(' · ')
}

async function uploaderNames(items: Asset[]): Promise<Map<string, string>> {
  const ids = [...new Set(items.map((a) => a.uploadedById).filter((id): id is string => Boolean(id)))]
  if (ids.length === 0) return new Map()
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
  return new Map(users.map((u) => [u.id, u.name]))
}

function Thumb({ asset, className }: { asset: Asset; className?: string }) {
  if (asset.kind === 'document') {
    return (
      <div className={cn('flex shrink-0 items-center justify-center rounded-md border bg-muted', className)}>
        <FileText className="size-4 text-muted-foreground" />
      </div>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- arbitrary uploads of unknown size behind an org-scoped route; next/image cannot optimise these.
    <img src={`/api/assets/${asset.id}`} alt={asset.name} loading="lazy" className={cn('shrink-0 rounded-md border bg-muted object-cover', className)} />
  )
}

function AssetRows({ items, uploaders, selectable }: { items: Asset[]; uploaders: Map<string, string>; selectable: boolean }) {
  return (
    <ul className="divide-y rounded-lg border">
      {items.map((a) => (
        <li key={a.id} className="group flex items-center gap-3 px-3 py-2.5">
          {selectable && <SelectRow id={a.id} label={a.name} />}
          <Thumb asset={a} className="size-10" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{a.name}</p>
            <p className="truncate text-xs text-muted-foreground tabular-nums">{metaLine(a, a.uploadedById ? uploaders.get(a.uploadedById) : undefined)}</p>
          </div>
          {selectable && <RenameAssetDialog asset={{ id: a.id, name: a.name }} />}
        </li>
      ))}
    </ul>
  )
}

function AssetCards({ items, selectable }: { items: Asset[]; selectable: boolean }) {
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
      {items.map((a) => (
        <li key={a.id} className="group">
          <div className="relative overflow-hidden rounded-lg border bg-muted/40">
            {selectable && <div className="absolute top-2 left-2 z-10 rounded-sm bg-background/90 p-0.5"><SelectRow id={a.id} label={a.name} /></div>}
            <Thumb asset={a} className="aspect-square w-full rounded-none border-0" />
          </div>
          <div className="mt-1.5 flex items-start gap-1">
            <p className="min-w-0 flex-1 truncate text-xs font-medium" title={a.name}>{a.name}</p>
            {selectable && <RenameAssetDialog asset={{ id: a.id, name: a.name }} />}
          </div>
        </li>
      ))}
    </ul>
  )
}

function ViewToggle({ query, disabled }: { query: ContentQuery; disabled?: boolean }) {
  const views = [
    { value: 'grid', icon: LayoutGrid, label: 'Grid view' },
    { value: 'list', icon: List, label: 'List view' },
  ] as const
  return (
    <div className="flex items-center gap-0.5 rounded-lg border p-0.5">
      {views.map(({ value, icon: Icon, label }) =>
        disabled ? (
          <Button key={value} size="icon-sm" variant="ghost" disabled aria-label={label}><Icon /></Button>
        ) : (
          <Link
            key={value}
            href={contentHref(query, { view: value })}
            aria-label={label}
            aria-current={query.view === value ? 'true' : undefined}
            className={cn('inline-flex size-7 items-center justify-center rounded-md', query.view === value ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60')}
          >
            <Icon className="size-4" />
          </Link>
        ),
      )}
    </div>
  )
}

function options(query: ContentQuery, folders: FolderWithCount[]) {
  const kind: FilterOption[] = [
    { value: '', label: 'All files', href: contentHref(query, { kind: '' }) },
    ...KINDS.map((k) => ({ value: k, label: KIND_LABELS[k], href: contentHref(query, { kind: k }) })),
  ]
  const folder: FilterOption[] = [
    { value: '', label: 'All folders', href: contentHref(query, { folder: '' }) },
    { value: 'unfiled', label: 'Unfiled', href: contentHref(query, { folder: 'unfiled' }) },
    ...folders.map((f) => ({ value: f.id, label: `${f.name} (${f.assetCount})`, href: contentHref(query, { folder: f.id }) })),
  ]
  const sort: FilterOption[] = SORTS.map((s) => ({ value: s, label: SORT_LABELS[s], href: contentHref(query, { sort: s }) }))
  const per: FilterOption[] = PER_PAGE.map((p) => ({ value: String(p), label: String(p), href: contentHref(query, { per: p }) }))
  return { kind, folder, sort, per }
}

/** Filter / folder / sort / view. Rendered disabled by the loading states, hence the flag. */
export function ToolbarRow({ query, folders, disabled }: { query: ContentQuery; folders: FolderWithCount[]; disabled?: boolean }) {
  const o = options(query, folders)
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <FilterSelect value={query.kind} options={o.kind} placeholder="Filter" label="Filter by file type" size="sm" className="rounded-full px-3" disabled={disabled} />
      <FilterSelect value={query.folder} options={o.folder} placeholder="Folder" label="Filter by folder" size="sm" className="rounded-full px-3" disabled={disabled} />
      {!disabled && <ManageFoldersDialog folders={folders.map((f) => ({ id: f.id, name: f.name, assetCount: f.assetCount }))} />}
      <span className="ml-auto text-xs text-muted-foreground">Sort by</span>
      <FilterSelect value={query.sort} options={o.sort} label="Sort by" size="sm" disabled={disabled} />
      <ViewToggle query={query} disabled={disabled} />
    </div>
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

function Footer({ query, page, perOptions }: { query: ContentQuery; page: AssetPage; perOptions: FilterOption[] }) {
  const from = page.total === 0 ? 0 : (page.page - 1) * page.perPage + 1
  const to = Math.min(page.total, page.page * page.perPage)
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-3 text-xs text-muted-foreground">
      <FilterSelect value={String(page.perPage)} options={perOptions} label="Results per page" size="sm" />
      <span className="tabular-nums">Showing results {from} - {to} of {page.total}</span>
      <div className="ml-auto flex items-center gap-1">
        <PageLink href={contentHref(query, { page: 1 })} label="First page" icon={ChevronsLeft} disabled={page.page <= 1} />
        <PageLink href={contentHref(query, { page: page.page - 1 })} label="Previous page" icon={ChevronLeft} disabled={page.page <= 1} />
        <form action="/content" className="flex items-center gap-1.5">
          <QueryFields query={query} />
          <span>Page</span>
          <Input name="page" defaultValue={String(page.page)} aria-label="Page number" className="h-7 w-12 px-1 text-center text-xs tabular-nums" />
          <span>of <span className="tabular-nums">{page.pages}</span></span>
        </form>
        <PageLink href={contentHref(query, { page: page.page + 1 })} label="Next page" icon={ChevronRight} disabled={page.page >= page.pages} />
        <PageLink href={contentHref(query, { page: page.pages })} label="Last page" icon={ChevronsRight} disabled={page.page >= page.pages} />
      </div>
    </div>
  )
}

export async function Results({ orgId, query: raw }: { orgId: string; query: ContentQuery }) {
  // Folders first, because an id we do not recognise falls back to every folder rather than
  // silently rendering an empty list — the same rule the campaigns folder rail follows.
  const folders = await listAssetFolders(orgId)
  const known = raw.folder === '' || raw.folder === 'unfiled' || folders.some((f) => f.id === raw.folder)
  const query: ContentQuery = known ? raw : { ...raw, folder: '' }
  const page = await listAssets(orgId, {
    search: query.q || undefined,
    // Explicit undefined is "every folder" — folderIdOf keeps unfiled (null) distinct from it.
    folderId: folderIdOf(query.folder),
    kind: query.kind || undefined,
    sort: query.sort,
    page: query.page,
    perPage: query.per,
  })
  const uploaders = await uploaderNames(page.items)
  const ids = page.items.map((a) => a.id)

  return (
    <>
      <ToolbarRow query={query} folders={folders} />
      <SelectionProvider rows={ids}>
        <BulkAssetToolbar folders={folders.map((f) => ({ id: f.id, name: f.name }))} />
        {page.items.length === 0 ? (
          <EmptyState icon={ImageIcon} title={query.q ? `No files match “${query.q}”.` : 'No files yet. Upload one to get started.'} />
        ) : (
          <>
            {query.view === 'list' && (
              <label className="mb-2 flex w-fit items-center gap-2 px-3 text-xs text-muted-foreground">
                <SelectAllRows label="file" />
                Select all on this page
              </label>
            )}
            {query.view === 'list' ? <AssetRows items={page.items} uploaders={uploaders} selectable /> : <AssetCards items={page.items} selectable />}
          </>
        )}
      </SelectionProvider>
      <Footer query={query} page={page} perOptions={options(query, folders).per} />
    </>
  )
}

/**
 * "My Logo" is not a third-party source: it reads the ids the Brand Kit stores, in its order,
 * and nothing here ever writes them.
 */
export async function LogoResults({ orgId, query }: { orgId: string; query: ContentQuery }) {
  const kit = await prisma.brandKit.findUnique({ where: { organizationId: orgId }, select: { logoAssetIds: true } })
  const found = await Promise.all((kit?.logoAssetIds ?? []).map((id) => getAsset(orgId, id)))
  const items = found.filter((a): a is Asset => a !== null)
  if (items.length === 0) {
    return (
      <EmptyState
        icon={Hexagon}
        title="No logo in your brand kit yet."
        action={
          <>
            <p className="max-w-sm text-xs text-muted-foreground">Add a logo to the brand kit and it shows up here, ready to drop into a campaign.</p>
            <Link href="/brand-kit" className={buttonVariants({ variant: 'outline' })}>Open brand kit</Link>
          </>
        }
      />
    )
  }
  const uploaders = await uploaderNames(items)
  return query.view === 'list' ? <AssetRows items={items} uploaders={uploaders} selectable={false} /> : <AssetCards items={items} selectable={false} />
}

/** The real streaming fallback: the controls are inert and the results area shows progress. */
export function ResultsFallback({ query = DEFAULT_QUERY }: { query?: ContentQuery }) {
  return (
    <>
      <ToolbarRow query={query} folders={[]} disabled />
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <div className="h-1 w-48 overflow-hidden rounded-full bg-muted">
          <div className="h-full w-1/3 animate-pulse rounded-full bg-teal-600" />
        </div>
        <p className="text-xs text-muted-foreground">Loading</p>
      </div>
    </>
  )
}
