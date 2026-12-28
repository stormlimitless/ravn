'use client'

const GOOD = '#0ca30c'
const CRITICAL = '#d03b3b'

export type DayPoint = { day: string; sent: number; bounced: number; complained: number }

function formatDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

export function SentChart({ data }: { data: DayPoint[] }) {
  const max = Math.max(1, ...data.map((d) => d.sent))

  return (
    <div>
      <div className="mb-2 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: GOOD }} />Delivered</span>
        <span className="flex items-center gap-1.5"><span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: CRITICAL }} />Bounced / complained</span>
      </div>
      <div className="flex h-32 items-end gap-1.5 rounded-lg border bg-card px-3 pt-4 pb-0">
        {data.map((d, i) => {
          const bad = d.bounced + d.complained
          const good = Math.max(0, d.sent - bad)
          const goodPct = (good / max) * 100
          const badPct = (bad / max) * 100
          // Tooltips near either end open inward so they never stick out past a narrow screen.
          const anchor = i < data.length / 4 ? 'left-0' : i >= (data.length * 3) / 4 ? 'right-0' : 'left-1/2 -translate-x-1/2'
          return (
            <div key={d.day} tabIndex={0} className="group/bar relative flex h-full flex-1 flex-col items-stretch justify-end outline-none">
              <div
                role="tooltip"
                className={`pointer-events-none absolute bottom-full ${anchor} z-10 mb-2 w-max rounded-md bg-popover px-2.5 py-1.5 text-xs text-popover-foreground opacity-0 shadow-md ring-1 ring-foreground/10 transition-opacity group-hover/bar:opacity-100 group-focus/bar:opacity-100`}
              >
                <div className="font-medium">{formatDay(d.day)}</div>
                <div><span className="font-medium tabular-nums">{d.sent}</span> sent</div>
                <div style={{ color: GOOD }}><span className="font-medium tabular-nums">{good}</span> delivered</div>
                {bad > 0 && <div style={{ color: CRITICAL }}><span className="font-medium tabular-nums">{bad}</span> bounced/complained</div>}
              </div>
              <div className="flex flex-col items-stretch justify-end gap-0.5" style={{ height: '100%' }}>
                {badPct > 0 && <div className="w-full rounded-t-[4px]" style={{ height: `${badPct}%`, backgroundColor: CRITICAL, minHeight: 2 }} />}
                {goodPct > 0 && <div className="w-full rounded-t-[4px] group-hover/bar:opacity-80" style={{ height: `${goodPct}%`, backgroundColor: GOOD, minHeight: good > 0 ? 2 : 0 }} />}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
