'use client'

import type { DayPoint } from '@/lib/stats'

function formatDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** Emails sent per day; the tooltip adds what happened to them. */
export function SentChart({ data }: { data: DayPoint[] }) {
  const max = Math.max(1, ...data.map((d) => d.sent))
  const ticks = [0, Math.floor(data.length / 2), data.length - 1]

  return (
    <figure aria-label="Emails sent per day">
      <div className="relative flex h-48 items-end gap-[2px] border-b border-border">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border" />
        <span aria-hidden className="absolute -top-2.5 right-0 bg-card pl-1 text-[11px] text-muted-foreground tabular-nums">{max.toLocaleString()}</span>
        {data.map((d, i) => {
          const anchor = i < data.length / 4 ? 'left-0' : i >= (data.length * 3) / 4 ? 'right-0' : 'left-1/2 -translate-x-1/2'
          return (
            <div key={d.day} tabIndex={0} aria-label={`${formatDay(d.day)}: ${d.sent} sent`} className="group/bar relative flex h-full flex-1 items-end outline-none">
              <div role="tooltip" className={`pointer-events-none absolute bottom-full ${anchor} z-10 mb-2 w-max rounded-md bg-popover px-2.5 py-1.5 text-xs text-popover-foreground opacity-0 shadow-md ring-1 ring-foreground/10 transition-opacity group-hover/bar:opacity-100 group-focus-visible/bar:opacity-100`}>
                <div className="mb-0.5 font-medium">{formatDay(d.day)}</div>
                <div className="grid grid-cols-[auto_auto] gap-x-3 tabular-nums">
                  <span className="text-muted-foreground">Sent</span><span className="text-right font-medium">{d.sent}</span>
                  <span className="text-muted-foreground">Opened</span><span className="text-right">{d.opened}</span>
                  <span className="text-muted-foreground">Clicked</span><span className="text-right">{d.clicked}</span>
                  {d.bounced + d.complained > 0 && <><span className="text-muted-foreground">Bounced or complained</span><span className="text-right">{d.bounced + d.complained}</span></>}
                </div>
              </div>
              <div className="absolute inset-0 rounded-t-[4px] group-hover/bar:bg-muted/60" />
              {d.sent > 0 && <div className="relative w-full rounded-t-[4px] bg-chart-1" style={{ height: `${(d.sent / max) * 100}%`, minHeight: 2 }} />}
            </div>
          )
        })}
      </div>
      <div aria-hidden className="relative mt-1.5 h-4 text-[11px] text-muted-foreground">
        {ticks.map((i, n) => (
          <span key={i} className={`absolute ${n === 0 ? 'left-0' : n === 2 ? 'right-0' : '-translate-x-1/2'}`} style={n === 1 ? { left: `${((i + 0.5) / data.length) * 100}%` } : undefined}>{formatDay(data[i].day)}</span>
        ))}
      </div>
    </figure>
  )
}
