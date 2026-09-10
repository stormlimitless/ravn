import type { Automation, AutomationRun, Contact, Event, RunState } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { cursorPage } from '@/lib/api/pagination'
import { runView } from '@/lib/api/views'
import { recordWebhookEvent } from '@/lib/webhooks/events'
import { createMessage, resolveFrom, SendError } from '@/lib/email/send'
import { matchesFilter } from '@/lib/segments/segments'
import { AutomationError, resolveStepContent, resumeKey } from './automations'
import { runContext, stepSource } from './context'
import { parseSteps, type SendStep, type Step } from './schemas'

export const STALLED_RUN_MS = 5 * 60_000
export type RunDeps = { queue: Queue }
export type StopReason = 'contact_undeliverable' | 'unsubscribed' | 'automation_archived'
type LoadedRun = AutomationRun & { automation: Automation; contact: Contact; event: Event | null }

export async function resumeStalledRuns(organizationId: string, queue: Queue): Promise<number> {
  const stalled = await prisma.automationRun.findMany({
    where: { organizationId, state: 'running', nextAt: { lt: new Date(Date.now() - STALLED_RUN_MS) }, automation: { state: 'active' } },
    select: { id: true, stepIndex: true, nextAt: true },
    take: 500,
  })
  for (const run of stalled) await queue.enqueue('automation.step', { runId: run.id }, { singletonKey: resumeKey(run) })
  return stalled.length
}

async function stopRun(runId: string, reason: StopReason): Promise<void> {
  const result = await prisma.automationRun.updateMany({ where: { id: runId, state: 'running' }, data: { state: 'stopped', stopReason: reason, finishedAt: new Date() } })
  if (result.count > 0) await emitRunWebhook(runId, 'automation.run.stopped')
}

async function failRun(runId: string, error: string): Promise<void> {
  const result = await prisma.automationRun.updateMany({ where: { id: runId, state: 'running' }, data: { state: 'failed', error: error.slice(0, 1000), finishedAt: new Date() } })
  if (result.count > 0) await emitRunWebhook(runId, 'automation.run.failed')
}

async function emitRunWebhook(runId: string, type: 'automation.run.completed' | 'automation.run.failed' | 'automation.run.stopped'): Promise<void> {
  try {
    const run = await prisma.automationRun.findUnique({
      where: { id: runId },
      include: { contact: { select: { id: true, email: true } }, automation: { select: { id: true, name: true } } },
    })
    if (!run) return
    await recordWebhookEvent(run.organizationId, type, runView(run), {})
  } catch (err) {
    console.error('Webhook emit failed', err)
  }
}

// Only the invocation that still sees the expected stepIndex may advance the run, so a retried job cannot skip a step.
// Only the invocation that still sees the expected stepIndex may advance the run, so a retried job cannot skip a
// step. Targets are forward-only, so stepIndex stays monotonic and this guard covers branches unchanged.
async function advance(runId: string, stepIndex: number, target: number, nextAt: Date | null): Promise<boolean> {
  const result = await prisma.automationRun.updateMany({
    where: { id: runId, state: 'running', stepIndex },
    data: { stepIndex: target, nextAt, path: { push: target } },
  })
  return result.count > 0
}

async function sendStep(run: LoadedRun, step: SendStep, stepIndex: number, deps: RunDeps): Promise<void> {
  const sender = await resolveFrom(run.organizationId, step.from)
  const content = stepSource(run.automation, await resolveStepContent(run.organizationId, step))
  const ctx = runContext(run.contact, run, run.automation, run.event, step.from)
  await createMessage(
    run.organizationId,
    {
      to: [run.contact.email],
      from: step.from,
      fromName: step.fromName ?? undefined,
      replyTo: step.replyTo ?? undefined,
      subject: content.subject,
      html: content.html,
      text: content.text ?? undefined,
      data: ctx.data,
      tags: ['automation', run.automationId],
      idempotencyKey: `automation:${run.id}:${stepIndex}`,
    },
    { queue: deps.queue },
    { contactId: run.contact.id, automationRunId: run.id, from: sender.from, fromName: sender.fromName, headers: ctx.headers },
  )
}

export async function executeRun(runId: string, deps: RunDeps): Promise<void> {
  const run = await prisma.automationRun.findUnique({ where: { id: runId }, include: { automation: true, contact: true, event: true } })
  if (!run || run.state !== 'running') return
  if (run.nextAt && run.nextAt.getTime() > Date.now() + 1000) return
  if (run.automation.state !== 'active') return
  const { contact, automation } = run
  if (contact.status === 'bounced' || contact.status === 'complained') return stopRun(run.id, 'contact_undeliverable')
  if (automation.triggerType === 'list_subscribed') {
    const membership = automation.triggerListId
      ? await prisma.listMembership.findUnique({ where: { contactId_listId: { contactId: contact.id, listId: automation.triggerListId } }, select: { status: true } })
      : null
    if (contact.status === 'unsubscribed' || membership?.status !== 'subscribed') return stopRun(run.id, 'unsubscribed')
  }

  let steps: Step[]
  try {
    steps = parseSteps(run.stepsSnapshot)
  } catch {
    return failRun(run.id, 'invalid_steps_snapshot: the run\'s stored steps do not parse')
  }
  let stepIndex = run.stepIndex
  while (stepIndex < steps.length) {
    const step = steps[stepIndex]
    if (step.type === 'wait') {
      const nextAt = new Date(Date.now() + step.seconds * 1000)
      if (!(await advance(run.id, stepIndex, stepIndex + 1, nextAt))) return
      await deps.queue.enqueue('automation.step', { runId: run.id }, { startAfter: nextAt, singletonKey: `${run.id}:${stepIndex + 1}` })
      return
    }
    if (step.type === 'exit') {
      const done = await prisma.automationRun.updateMany({ where: { id: run.id, state: 'running', stepIndex }, data: { state: 'completed', finishedAt: new Date(), nextAt: null } })
      if (done.count > 0) await emitRunWebhook(run.id, 'automation.run.completed')
      return
    }
    if (step.type === 'branch') {
      const target = (await matchesFilter(run.organizationId, run.contactId, step.filter)) ? step.then : step.otherwise
      if (!(await advance(run.id, stepIndex, target, new Date()))) return
      stepIndex = target
      continue
    }
    try {
      await sendStep(run, step, stepIndex, deps)
    } catch (err) {
      if (err instanceof SendError || err instanceof AutomationError) return failRun(run.id, `${err.code}: ${err.message}`)
      throw err
    }
    if (!(await advance(run.id, stepIndex, stepIndex + 1, new Date()))) return
    stepIndex++
  }
  const result = await prisma.automationRun.updateMany({ where: { id: run.id, state: 'running', stepIndex: steps.length }, data: { state: 'completed', finishedAt: new Date(), nextAt: null } })
  if (result.count > 0) await emitRunWebhook(run.id, 'automation.run.completed')
}

export type RunFilter = { automationId?: string; contactId?: string; state?: RunState; cursor?: string; limit?: number }

export async function listRuns(organizationId: string, opts: RunFilter) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.automationRun.findFirst({ where: { id: opts.cursor, organizationId }, select: { id: true } })
    if (!owned) return { items: [] as Array<AutomationRun & { contact: { id: string; email: string }; automation: { id: string; name: string } }>, nextCursor: null }
  }
  const rows = await prisma.automationRun.findMany({
    where: {
      organizationId,
      ...(opts.automationId ? { automationId: opts.automationId } : {}),
      ...(opts.contactId ? { contactId: opts.contactId } : {}),
      ...(opts.state ? { state: opts.state } : {}),
    },
    include: { contact: { select: { id: true, email: true } }, automation: { select: { id: true, name: true } } },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}
