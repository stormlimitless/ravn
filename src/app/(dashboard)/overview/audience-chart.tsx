'use client'

import type { GrowthPoint } from '@/lib/stats'

const W = 1000
const H = 100

function formatDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** Contacts on file at the end of each day, on a scale from zero. */
export function AudienceChart({ data }: { data: GrowthPoint[] }) {
  const totals = data.map((d) => d.total)
  const max = Math.max(...totals)
  const span = Math.max(1, max)
  // Each point sits in the middle of its hover column.
  const x = (i: number) => ((i + 0.5) / data.length) * W
  const y = (v: number) => H - (v / span) * H * 0.9
  const line = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d.total).toFixed(1)}`).join(' ')
  const area = `${line} L${x(data.length - 1).toFixed(1)},${H} L${x(0).toFixed(1)},${H} Z`
  const ticks = [0, Math.floor(data.length / 2), data.length - 1]

  return (
    <figure aria-label="Contacts over time">
      <div className="relative h-48 border-b border-border">
        <span aria-hidden className="absolute -top-2.5 right-0 z-10 bg-card pl-1 text-[11px] text-muted-foreground tabular-nums">{max.toLocaleString()}</span>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[10%] border-t border-dashed border-border" />
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible text-chart-2" aria-hidden>
          <path d={area} className="fill-current opacity-10" />
          <path d={line} fill="none" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        <div className="absolute inset-0 flex">
          {data.map((d, i) => {
            // Beside the crosshair, on whichever side has room.
            const anchor = i < data.length / 2 ? 'left-[calc(50%+10px)]' : 'right-[calc(50%+10px)]'
            return (
              <div key={d.day} tabIndex={0} aria-label={`${formatDay(d.day)}: ${d.total} contacts, ${d.added} added`} className="group/day relative h-full flex-1 outline-none">
                <div aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-foreground/30 opacity-0 group-hover/day:opacity-100 group-focus-visible/day:opacity-100" />
                <div
                  aria-hidden
                  className="absolute left-1/2 size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-chart-2 opacity-0 ring-2 ring-card group-hover/day:opacity-100 group-focus-visible/day:opacity-100"
                  style={{ bottom: `${100 - y(d.total)}%` }}
                />
                <div role="tooltip" className={`pointer-events-none absolute top-2 ${anchor} z-20 w-max rounded-md bg-popover px-2.5 py-1.5 text-xs text-popover-foreground opacity-0 shadow-md ring-1 ring-foreground/10 transition-opacity group-hover/day:opacity-100 group-focus-visible/day:opacity-100`}>
                  <div className="mb-0.5 font-medium">{formatDay(d.day)}</div>
                  <div className="grid grid-cols-[auto_auto] gap-x-3 tabular-nums">
                    <span className="text-muted-foreground">Contacts</span><span className="text-right font-medium">{d.total.toLocaleString()}</span>
                    <span className="text-muted-foreground">Added</span><span className="text-right">{d.added > 0 ? `+${d.added.toLocaleString()}` : '0'}</span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <div aria-hidden className="relative mt-1.5 h-4 text-[11px] text-muted-foreground">
        {ticks.map((i, n) => (
          <span key={i} className={`absolute ${n === 0 ? 'left-0' : n === 2 ? 'right-0' : '-translate-x-1/2'}`} style={n === 1 ? { left: `${((i + 0.5) / data.length) * 100}%` } : undefined}>{formatDay(data[i].day)}</span>
        ))}
      </div>
    </figure>
  )
}
