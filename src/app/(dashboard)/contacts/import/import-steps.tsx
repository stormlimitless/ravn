import { cn } from '@/lib/utils'

const STEPS = ['Upload', 'Map columns', 'Import']

export function ImportSteps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <div className="mb-6 flex items-center text-sm">
      {STEPS.map((label, i) => {
        const n = i + 1
        const active = n === current
        const done = n < current
        return (
          <div key={label} className="flex items-center">
            {i > 0 && <div className="h-px w-8 bg-border" />}
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs tabular-nums',
                  active && 'border-primary bg-primary text-primary-foreground',
                  done && 'border-primary text-primary',
                  !active && !done && 'text-muted-foreground'
                )}
              >
                {n}
              </div>
              <span className={cn(active ? 'font-medium' : 'text-muted-foreground')}>{label}</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
