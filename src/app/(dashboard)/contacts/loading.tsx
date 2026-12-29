import { Skeleton } from '@/components/ui/skeleton'
import { COLUMNS } from './contact-list'

export default function Loading() {
  return (
    <>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <Skeleton className="h-8 w-40" />
        <div className="flex flex-wrap gap-2"><Skeleton className="h-8 w-28" /><Skeleton className="h-8 w-28" /><Skeleton className="h-8 w-32" /></div>
      </div>
      <Skeleton className="-mt-3 mb-4 h-4 w-full max-w-80" />
      <Skeleton className="mb-3 h-9 w-full max-w-sm rounded-full" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Skeleton className="h-7 w-28 rounded-full" />
        <Skeleton className="h-7 w-24 rounded-full" />
        <Skeleton className="h-7 w-24 rounded-full" />
        <Skeleton className="ml-auto h-7 w-36 rounded-full" />
      </div>
      <div className="space-y-px">
        <div className="flex gap-2 border-b pb-2">
          {Array.from({ length: COLUMNS }).map((_, i) => (
            <Skeleton key={i} className="h-4 flex-1" />
          ))}
        </div>
        {Array.from({ length: 6 }).map((_, row) => (
          <div key={row} className="flex items-center gap-2 py-3">
            {Array.from({ length: COLUMNS }).map((_, i) => (
              <Skeleton key={i} className="h-10 flex-1" />
            ))}
          </div>
        ))}
      </div>
    </>
  )
}
