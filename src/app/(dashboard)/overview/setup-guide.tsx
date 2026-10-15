import Link from 'next/link'
import { Check, ChevronRight } from 'lucide-react'
import { ProgressRing } from '@/components/progress-ring'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { sectionProgress, type GuideSection } from '@/lib/setup-guide'
import { cn } from '@/lib/utils'

function overviewHref(section: string): string {
  return `/overview?guide=${section}`
}

function Tick({ done }: { done: boolean }) {
  return (
    <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full border', done ? 'border-transparent bg-primary text-primary-foreground' : 'border-muted-foreground/40')} aria-hidden>
      {done && <Check className="size-3" />}
    </span>
  )
}

/** The left rail: one row per section, the active one lifted into a card. */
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
            href={overviewHref(section.id)}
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
                    <Link href={task.href} className="mt-3 inline-block"><Button size="sm">{task.cta}</Button></Link>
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
