import Link from 'next/link'
import { CalendarDays, List, Search } from 'lucide-react'
import { FilterSelect, type FilterOption } from '@/components/filter-select'
import { PageHeader } from '@/components/page-header'
import { QueryFields } from '@/components/query-fields'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { requireOrg } from '@/lib/auth/current-user'
import { CAMPAIGN_SORTS } from '@/lib/campaigns/campaigns'
import { listLists } from '@/lib/contacts/lists'
import { formErrorMessage } from '@/lib/form-errors'
import { cn } from '@/lib/utils'
import { CampaignCalendar } from './campaign-calendar'
import { CampaignList } from './campaign-list'
import { folderRailData } from './folder-data'
import { CreateFolderDialog, EditFolderDialog } from './folder-dialogs'
import {
  archivedOf,
  campaignsHref,
  parseQuery,
  queryRecord,
  SORT_LABELS,
  STATE_LABELS,
  STATES,
  stateOf,
  TABS,
  TYPE_LABELS,
  TYPES,
  type CampaignQuery,
  type RawQuery,
} from './query'

const TAB_META = { list: { label: 'List', icon: List }, calendar: { label: 'Calendar', icon: CalendarDays } } as const

function Tabs({ query }: { query: CampaignQuery }) {
  return (
    <nav aria-label="Campaign views" className="mb-4 flex items-center gap-1 border-b">
      {TABS.map((t) => {
        const { label, icon: Icon } = TAB_META[t]
        const active = query.tab === t
        return (
          <Link
            key={t}
            href={campaignsHref(query, { tab: t })}
            aria-current={active ? 'page' : undefined}
            className={cn('-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium', active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}
          >
            <Icon className="size-4" />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<RawQuery> }) {
  const { org } = await requireOrg()
  const raw = await searchParams
  const parsed = parseQuery(raw)
  const error = typeof raw.error === 'string' ? raw.error : undefined
  const [rail, lists] = await Promise.all([folderRailData(org.id, { state: stateOf(parsed), archived: archivedOf(parsed) }), listLists(org.id)])
  // ?folder=unfiled is a real filter (folderId: null), not the absence of one. An id we do not
  // recognise falls back to no filter instead of silently rendering an empty list.
  const known = parsed.folder === '' || parsed.folder === 'unfiled' || rail.folders.some((f) => f.id === parsed.folder)
  const query: CampaignQuery = known ? parsed : { ...parsed, folder: '' }
  const selectedFolder = rail.folders.find((f) => f.id === query.folder)

  const type: FilterOption[] = [
    { value: '', label: 'All', href: campaignsHref(query, { type: '' }) },
    ...TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t], href: campaignsHref(query, { type: t }) })),
  ]
  const status: FilterOption[] = [
    { value: '', label: 'All', href: campaignsHref(query, { status: '' }) },
    ...STATES.map((s) => ({ value: s, label: STATE_LABELS[s], href: campaignsHref(query, { status: s }) })),
    { value: 'archived', label: 'Archived', href: campaignsHref(query, { status: 'archived' }) },
  ]
  const folder: FilterOption[] = [
    { value: '', label: 'All', href: campaignsHref(query, { folder: '' }) },
    { value: 'unfiled', label: `Unfiled (${rail.unfiled})`, href: campaignsHref(query, { folder: 'unfiled' }) },
    ...rail.folders.map((f) => ({ value: f.id, label: `${f.name} (${f.count})`, href: campaignsHref(query, { folder: f.id }) })),
  ]
  const sort: FilterOption[] = CAMPAIGN_SORTS.map((s) => ({ value: s, label: SORT_LABELS[s], href: campaignsHref(query, { sort: s }) }))
  const filtered = Boolean(query.q || query.status || query.type || query.folder) || query.sort !== 'edited'

  return (
    <>
      <PageHeader
        title="All campaigns"
        actions={
          <div className="flex gap-2">
            <Link href="/overview" className={buttonVariants({ variant: 'outline' })}>View analytics</Link>
            <Link href="/campaigns/new" className={buttonVariants()}>Create</Link>
          </div>
        }
      />
      {error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(error)}</AlertDescription></Alert>}
      <Tabs query={query} />
      <form action="/campaigns" className="relative mb-3 max-w-sm">
        <QueryFields fields={queryRecord(query)} except={['q']} />
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input name="q" type="search" defaultValue={query.q} placeholder="Search campaigns" aria-label="Search campaigns" className="h-9 rounded-full pl-9" />
      </form>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <FilterSelect prefix="Type" value={query.type} options={type} />
        <FilterSelect prefix="Status" value={query.status} options={status} />
        <FilterSelect prefix="Folder" value={query.folder} options={folder} />
        {/* EditFolderDialog's trigger only shows on hover of its group, which is the wrapper here. */}
        <span className="group flex items-center">
          <CreateFolderDialog />
          {selectedFolder && <EditFolderDialog folder={{ id: selectedFolder.id, name: selectedFolder.name }} />}
        </span>
        {filtered && <Link href={campaignsHref(query, { q: '', status: '', type: '', folder: '', sort: 'edited' })} className="px-1 text-sm text-muted-foreground hover:text-foreground hover:underline">Clear</Link>}
        {/* Sort is meaningless on the calendar, where the grid decides the order. */}
        {query.tab === 'list' && <FilterSelect prefix="Sort" value={query.sort} options={sort} className="ml-auto" />}
      </div>
      {query.tab === 'calendar' ? (
        <CampaignCalendar orgId={org.id} query={query} />
      ) : (
        <CampaignList orgId={org.id} query={query} folders={rail.folders.map((f) => ({ id: f.id, name: f.name }))} lists={lists.map((l) => ({ id: l.id, name: l.name }))} />
      )}
    </>
  )
}
