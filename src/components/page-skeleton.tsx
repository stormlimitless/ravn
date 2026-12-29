import { Skeleton } from '@/components/ui/skeleton'

function Header({ actions = 1 }: { actions?: number }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="flex gap-2">{Array.from({ length: actions }, (_, i) => <Skeleton key={i} className="h-8 w-28" />)}</div>
    </div>
  )
}

/** A list page while it loads: title, a filter row and table rows. */
export function ListSkeleton({ columns = 4, rows = 8 }: { columns?: number; rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <Header />
      <div className="mb-4 flex flex-wrap gap-2">
        <Skeleton className="h-9 w-full max-w-sm rounded-full" />
        <Skeleton className="h-9 w-28 rounded-full" />
      </div>
      <div className="rounded-lg border bg-card">
        <div className="flex gap-4 border-b px-4 py-3">{Array.from({ length: columns }, (_, i) => <Skeleton key={i} className="h-4 flex-1" />)}</div>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex items-center gap-4 border-b px-4 py-3.5 last:border-0">
            {Array.from({ length: columns }, (_, i) => <Skeleton key={i} className={i === 0 ? 'h-5 flex-[2]' : 'h-5 flex-1'} />)}
          </div>
        ))}
      </div>
    </div>
  )
}

/** A detail or form page while it loads: title, a strip of figures and two content cards. */
export function DetailSkeleton({ stats = 0 }: { stats?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <Header actions={2} />
      {stats > 0 && (
        <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: stats }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
        </div>
      )}
      <div className="mb-4 flex gap-4 border-b pb-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-6 w-20" />)}</div>
      <div className="space-y-4">
        <Skeleton className="h-56 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
      </div>
    </div>
  )
}
