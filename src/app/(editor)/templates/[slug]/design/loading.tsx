import { Skeleton } from '@/components/ui/skeleton'

/** The builder loads the template, the brand kit, the asset library and the template list. */
export default function Loading() {
  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <Skeleton className="size-7 rounded-md" />
        <Skeleton className="h-4 w-48" />
        <div className="ml-auto flex gap-2"><Skeleton className="h-8 w-20" /><Skeleton className="h-8 w-24" /><Skeleton className="h-8 w-28" /></div>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="w-14 shrink-0 border-r" />
        <div className="w-80 shrink-0 space-y-2 border-r p-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
        </div>
        <div className="flex-1 p-6"><Skeleton className="mx-auto h-full w-150 max-w-full" /></div>
      </div>
    </div>
  )
}
