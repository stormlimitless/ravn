import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

const TONES: Record<string, string> = {
  verified: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  confirmed: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  delivered: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  active: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  subscribed: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  published: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  done: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  sent: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
  queued: 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-200',
  sending: 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-200',
  unsubscribed: 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-200',
  draft: 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-200',
  cancelled: 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-200',
  uploaded: 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-200',
  pending: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  scheduled: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  processing: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  skipped: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  bounced: 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200',
  complained: 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200',
  failed: 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200',
  error: 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200',
  running: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
  completed: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  stopped: 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-200',
  archived: 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-200',
  paused: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  inactive: 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-200',
  disabled: 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-200',
}

export function StateBadge({ value }: { value: string }) {
  return <Badge variant="outline" className={cn('capitalize border-transparent', TONES[value])}>{value}</Badge>
}
