import Link from 'next/link'
import { Camera, Film, Hexagon, ImageIcon, Palette, Search, ShoppingBag, type LucideIcon } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { ALLOWED_MIME } from '@/lib/content/assets'
import { cn } from '@/lib/utils'
import { contentHref, SOURCES, type ContentQuery, type Source } from './query'
import { UploadSplitButton } from './upload-button'

export const SOURCE_META: Record<Source, { label: string; icon: LucideIcon; badge?: string; blurb?: string }> = {
  uploads: { label: 'Uploads', icon: ImageIcon },
  products: { label: 'My Products', icon: ShoppingBag, blurb: 'Connect a store to pull product images and prices into your emails.' },
  instagram: { label: 'Instagram', icon: Camera, blurb: 'Connect an Instagram account to browse your own photos here.' },
  giphy: { label: 'Giphy', icon: Film, blurb: 'Connect Giphy to search for GIFs without leaving the studio.' },
  logo: { label: 'My Logo', icon: Hexagon },
  canva: { label: 'Canva', icon: Palette, badge: 'New', blurb: 'Connect Canva to open your designs here and drop them into a campaign.' },
}

const UPLOAD_HINT = 'PNG, JPEG, GIF, WebP, SVG or PDF — up to 10 MB each.'

// The query string is replaced wholesale by a GET submit, so anything worth keeping has to be
// restated as a hidden field. `page` is deliberately never carried: a new search starts at one.
const CARRIED = ['source', 'q', 'folder', 'kind', 'sort', 'per', 'view'] as const
type Carried = (typeof CARRIED)[number]

export function QueryFields({ query, except = [] }: { query: ContentQuery; except?: readonly Carried[] }) {
  return (
    <>
      {CARRIED.filter((k) => !except.includes(k) && String(query[k]) !== '').map((k) => (
        <input key={k} type="hidden" name={k} value={String(query[k])} />
      ))}
    </>
  )
}

function SourceRail({ query, disabled }: { query: ContentQuery; disabled?: boolean }) {
  return (
    <nav aria-label="Content sources" className="overflow-x-auto border-b p-2 md:w-[220px] md:shrink-0 md:border-b-0 md:p-3">
      <ul className="flex gap-1 md:flex-col md:gap-0.5">
        {SOURCES.map((s) => {
          const { label, icon: Icon, badge } = SOURCE_META[s]
          const active = query.source === s
          const className = cn('flex items-center gap-2 rounded-md px-2.5 py-2 text-sm whitespace-nowrap', active ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:bg-muted/60')
          const body = (
            <>
              <Icon className="size-4 shrink-0" />
              <span className="md:min-w-0 md:flex-1 md:truncate">{label}</span>
              {badge && <Badge className="h-4 shrink-0 bg-purple-600 px-1.5 text-[10px] text-white">{badge}</Badge>}
            </>
          )
          return (
            <li key={s}>
              {disabled ? (
                <span className={cn(className, 'opacity-50')}>{body}</span>
              ) : (
                <Link href={contentHref(query, { source: s })} aria-current={active ? 'page' : undefined} className={className}>{body}</Link>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** The frame every source shares: header, source rail and the search / upload row. */
export function StudioShell({ query, disabled, children }: { query: ContentQuery; disabled?: boolean; children: React.ReactNode }) {
  return (
    <>
      <PageHeader
        title="Content Studio"
        actions={<Link href="/campaigns" className="text-sm font-medium text-teal-700 hover:underline dark:text-teal-400">Close</Link>}
      />
      <div className="flex flex-col rounded-xl border bg-background md:flex-row md:items-stretch">
        <SourceRail query={query} disabled={disabled} />
        <div className="min-w-0 flex-1 p-4 md:border-l md:p-5">
          <div className="mb-4 flex items-center gap-3">
            <form action="/content" className="relative min-w-0 flex-1">
              <QueryFields query={query} except={['q']} />
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input name="q" type="search" defaultValue={query.q} placeholder="Search files" aria-label="Search files" disabled={disabled} className="h-10 rounded-full pl-9" />
            </form>
            <UploadSplitButton accept={ALLOWED_MIME.join(',')} hint={UPLOAD_HINT} disabled={disabled} />
          </div>
          {children}
        </div>
      </div>
    </>
  )
}
