import Link from 'next/link'
import { Workflow } from 'lucide-react'
import type { Automation, RunState } from '@prisma/client'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EMPTY_RUN_COUNTS, getRunCounts } from '@/lib/automations/automations'
import { listRuns } from '@/lib/automations/runs'
import { stepCountOf, visitedSteps } from '@/lib/api/views'

const STATES: RunState[] = ['running', 'completed', 'stopped', 'failed']

function Stat({ label, value }: { label: string; value: number }) {
  return <Card><CardHeader className="pb-2"><CardDescription>{label}</CardDescription><CardTitle className="text-2xl tabular-nums sm:text-3xl">{value}</CardTitle></CardHeader></Card>
}

function PathTrail({ steps }: { steps: number[] }) {
  if (steps.length === 0) return <span className="text-muted-foreground">—</span>
  // The trail is circles and connectors; without a label a screen reader just reads "123".
  return (
    <div className="flex items-center" role="img" aria-label={`Path: ${steps.join(' → ')}`}>
      {steps.map((n, i) => (
        <div key={i} className="flex items-center">
          {i > 0 && <div className="h-px w-2.5 bg-border" />}
          <div className="flex size-5 items-center justify-center rounded-full border bg-muted text-[10px] tabular-nums">{n}</div>
        </div>
      ))}
    </div>
  )
}

export async function AutomationRuns({ organizationId, automation, state, cursor }: { organizationId: string; automation: Automation; state?: string; cursor?: string }) {
  const filter = STATES.includes(state as RunState) ? (state as RunState) : undefined
  const [counts, page] = await Promise.all([
    getRunCounts(organizationId, [automation.id]),
    listRuns(organizationId, { automationId: automation.id, state: filter, cursor, limit: 50 }),
  ])
  const c = counts.get(automation.id) ?? EMPTY_RUN_COUNTS
  const carry: Record<string, string> = filter ? { state: filter } : {}
  const nextHref = page.nextCursor ? `/automations/${automation.id}?${new URLSearchParams({ ...carry, cursor: page.nextCursor })}` : null
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label="Running" value={c.running} />
        <Stat label="Completed" value={c.completed} />
        <Stat label="Stopped" value={c.stopped} />
        <Stat label="Failed" value={c.failed} />
      </div>
      <form className="flex gap-2">
        <Select name="state" defaultValue={filter ?? ''}>
          <SelectTrigger aria-label="Run state"><SelectValue placeholder="Any state" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="">Any state</SelectItem>
            {STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button type="submit" variant="outline">Filter</Button>
        <Link href={`/messages?tag=${encodeURIComponent(automation.id)}`} className="text-sm self-center underline">Messages</Link>
      </form>
      {page.items.length === 0 ? (
        <EmptyState icon={Workflow} title="No runs yet." />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>State</TableHead><TableHead>Step</TableHead><TableHead>Path</TableHead><TableHead>Next</TableHead><TableHead>Started</TableHead><TableHead>Finished</TableHead><TableHead>Reason</TableHead></TableRow></TableHeader>
          <TableBody>
            {page.items.map((r) => {
              const stepCount = stepCountOf(r.stepsSnapshot)
              return (
              <TableRow key={r.id}>
                <TableCell><Link className="underline" href={`/contacts/${r.contact.id}`}>{r.contact.email}</Link></TableCell>
                <TableCell><StateBadge value={r.state} /></TableCell>
                <TableCell className="text-xs">{Math.min(r.stepIndex, stepCount)} of {stepCount}</TableCell>
                <TableCell><PathTrail steps={visitedSteps(r.path, stepCount).map((i) => i + 1)} /></TableCell>
                <TableCell className="text-xs">{r.state === 'running' && r.nextAt ? r.nextAt.toLocaleString() : '—'}</TableCell>
                <TableCell className="text-xs">{r.startedAt.toLocaleString()}</TableCell>
                <TableCell className="text-xs">{r.finishedAt ? r.finishedAt.toLocaleString() : '—'}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{r.stopReason ?? r.error ?? ''}</TableCell>
              </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      {nextHref && <div><Link href={nextHref} className={buttonVariants({ variant: 'outline' })}>Next page</Link></div>}
    </div>
  )
}
