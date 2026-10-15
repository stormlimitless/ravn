import { cn } from '@/lib/utils'

const SIZE = 40
const STROKE = 3
const RADIUS = (SIZE - STROKE) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** The `n/m` dial Mailchimp puts in the corner of each setup-guide section. */
export function ProgressRing({ done, total, className }: { done: number; total: number; className?: string }) {
  const fraction = total === 0 ? 0 : done / total
  return (
    <span className={cn('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: SIZE, height: SIZE }}>
      {/* Rotated so the arc starts at twelve o'clock rather than three. */}
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="-rotate-90" aria-hidden>
        <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={STROKE} className="stroke-muted" />
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
          className="stroke-primary"
        />
      </svg>
      <span className="absolute text-[11px] font-medium tabular-nums">{done}/{total}</span>
    </span>
  )
}
