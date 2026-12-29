import Link from 'next/link'
import { Check, ChevronRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { sectionProgress, type GuideSection } from '@/lib/setup-guide'
import { cn } from '@/lib/utils'

const RING = 40
const RING_STROKE = 3
const RING_RADIUS = (RING - RING_STROKE) / 2
const RING_LENGTH = 2 * Math.PI * RING_RADIUS

function ProgressRing({ done, total }: { done: number; total: number }) {
  const fraction = total === 0 ? 0 : done / total
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: RING, height: RING }}>
      {/* Rotated so the arc starts at twelve o'clock rather than three. */}
      <svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} className="-rotate-90" aria-hidden>
        <circle cx={RING / 2} cy={RING / 2} r={RING_RADIUS} fill="none" strokeWidth={RING_STROKE} className="stroke-muted" />
        <circle
          cx={RING / 2}
          cy={RING / 2}
          r={RING_RADIUS}
          fill="none"
          strokeWidth={RING_STROKE}
          strokeLinecap="round"
          strokeDasharray={RING_LENGTH}
          strokeDashoffset={RING_LENGTH * (1 - fraction)}
          className="stroke-primary"
        />
      </svg>
      <span className="absolute text-[11px] font-medium tabular-nums">{done}/{total}</span>
    </span>
  )
}

function Tick({ done }: { done: boolean }) {
  return (
    <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full border', done ? 'border-transparent bg-primary text-primary-foreground' : 'border-muted-foreground/40')} aria-hidden>
      {done && <Check className="size-3" />}
    </span>
  )
}

function SectionRail({ sections, active }: { sections: GuideSection[]; active: GuideSection }) {
  return (
    <nav aria-label="Setup guide sections" className="flex shrink-0 flex-col gap-1 sm:w-56">
      {sections.map((section) => {
        const { done, total } = sectionProgress(section)
        const complete = done === total
        const current = section.id === active.id
        return (
          <Link
            key={section.id}
            href={`/overview?guide=${section.id}`}
            aria-current={current ? 'page' : undefined}
            className={cn('flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm', current ? 'border bg-card font-medium shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}
          >
            <span>
              {section.title}
              <span className="block text-xs font-normal text-muted-foreground">{complete ? 'All tasks complete' : `${total - done} left`}</span>
            </span>
            {complete ? <Check className="size-4 shrink-0 text-primary" /> : <ChevronRight className="size-4 shrink-0" />}
          </Link>
        )
      })}
    </nav>
  )
}

export function SetupGuide({ sections, active }: { sections: GuideSection[]; active: GuideSection }) {
  const { done, total } = sectionProgress(active)
  // The first unfinished task is the one worth expanding; a finished section expands nothing.
  const next = active.tasks.find((t) => !t.done)

  return (
    <div className="flex flex-col gap-4 sm:flex-row">
      <SectionRail sections={sections} active={active} />
      <Card className="flex-1">
        {/* CardAction is what makes CardHeader's grid reserve the right-hand column for the ring. */}
        <CardHeader className="border-b">
          <CardTitle><h2 className="text-lg font-semibold">{active.title}</h2></CardTitle>
          <CardDescription><Badge variant="secondary" className="font-normal">{active.reason}</Badge></CardDescription>
          <CardAction><ProgressRing done={done} total={total} /></CardAction>
        </CardHeader>
        <CardContent className="space-y-1 pt-4">
          {active.tasks.map((task) => {
            const expanded = task.id === next?.id
            return (
              <div key={task.id} className={cn('rounded-lg', expanded && 'border bg-muted/40 p-4')}>
                <div className={cn('flex items-center gap-3', !expanded && 'px-1 py-2')}>
                  <Tick done={task.done} />
                  <h3 className={cn('text-sm', task.done ? 'text-muted-foreground' : 'font-medium')}>{task.title}</h3>
                </div>
                {expanded && (
                  <div className="mt-2 pl-8">
                    <p className="text-sm text-muted-foreground">{task.description}</p>
                    <Link href={task.href} className={cn(buttonVariants({ size: 'sm' }), 'mt-3')}>{task.cta}</Link>
                  </div>
                )}
              </div>
            )
          })}
        </CardContent>
      </Card>
    </div>
  )
}
