import Link from 'next/link'
import { addDays, addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, isToday, parse, startOfMonth, startOfWeek } from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { campaignDate, listCampaignsInRange } from '@/lib/campaigns/campaigns'
import { cn } from '@/lib/utils'
import { archivedOf, campaignsHref, folderIdOf, stateOf, type CampaignQuery } from './query'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const key = (d: Date) => format(d, 'yyyy-MM-dd')

/** `query.month` is validated as YYYY-MM upstream; '' means "the month we are in now". */
function monthOf(month: string): Date {
  // The reference date must be day 1: date-fns keeps unparsed fields, so parsing '2026-02' on the
  // 31st would otherwise overflow into March.
  return month ? startOfMonth(parse(month, 'yyyy-MM', new Date(2000, 0, 1))) : startOfMonth(new Date())
}

function MonthLink({ query, month, label, children }: { query: CampaignQuery; month: Date; label: string; children: React.ReactNode }) {
  return (
    <Link href={campaignsHref(query, { tab: 'calendar', month: format(month, 'yyyy-MM') })} aria-label={label}>
      <Button variant="outline" size="icon-sm">{children}</Button>
    </Link>
  )
}

/**
 * A month grid built from date maths rather than a calendar dependency. Each campaign sits on its
 * `campaignDate` — completed, started, scheduled or created, most definitive first — and the grid
 * spills into the neighbouring months so every week is a full row.
 */
export async function CampaignCalendar({ orgId, query }: { orgId: string; query: CampaignQuery }) {
  const month = monthOf(query.month)
  // eachDayOfInterval yields midnights, so the last cell + 1 day is the exact exclusive bound and
  // nothing outside the grid is ever fetched.
  const days = eachDayOfInterval({ start: startOfWeek(month), end: endOfWeek(endOfMonth(month)) })
  const items = await listCampaignsInRange(
    orgId,
    { from: days[0], to: addDays(days[days.length - 1], 1) },
    { search: query.q || undefined, state: stateOf(query), archived: archivedOf(query), folderId: folderIdOf(query.folder) },
  )
  const byDay = new Map<string, typeof items>()
  for (const c of items) {
    const k = key(campaignDate(c))
    byDay.set(k, [...(byDay.get(k) ?? []), c])
  }

  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <MonthLink query={query} month={addMonths(month, -1)} label="Previous month"><ChevronLeft /></MonthLink>
        <h2 className="text-sm font-semibold tabular-nums">{format(month, 'MMMM yyyy')}</h2>
        <MonthLink query={query} month={addMonths(month, 1)} label="Next month"><ChevronRight /></MonthLink>
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">{items.length} campaigns in view</span>
      </div>
      <div className="grid grid-cols-7 overflow-hidden rounded-lg border">
        {WEEKDAYS.map((d) => (
          <div key={d} className="bg-muted/40 px-2 py-1.5 text-xs font-medium text-muted-foreground">{d}</div>
        ))}
        {days.map((d) => {
          const inMonth = isSameMonth(d, month)
          return (
            // Seven weekday headers come first, so every first-column cell is child 7n+1.
            <div key={key(d)} className={cn('min-h-24 border-t border-l p-1.5 [&:nth-child(7n+1)]:border-l-0', !inMonth && 'bg-muted/20')}>
              <span className={cn('inline-flex size-5 items-center justify-center rounded-full text-xs tabular-nums', inMonth ? 'text-foreground' : 'text-muted-foreground', isToday(d) && 'bg-primary font-medium text-primary-foreground')}>
                {format(d, 'd')}
              </span>
              <div className="mt-1 flex flex-col gap-1">
                {(byDay.get(key(d)) ?? []).map((c) => (
                  <Link key={c.id} href={`/campaigns/${c.id}`} title={`${c.name} — ${c.state}`} className="truncate rounded-md bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-900 hover:bg-sky-200 dark:bg-sky-950 dark:text-sky-200">
                    {c.name}
                  </Link>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}
