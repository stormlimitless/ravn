import type { Automation, AutomationRun, Contact, Event, RunState } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { cursorPage } from '@/lib/api/pagination'
import { runView } from '@/lib/api/views'
import { recordWebhookEvent } from '@/lib/webhooks/events'
import { signPayload } from '@/lib/webhooks/signature'
import { REQUEST_TIMEOUT_MS } from '@/lib/webhooks/delivery'
import { createMessage, resolveFrom, SendError } from '@/lib/email/send'
import { subscribeToList, unsubscribeFromList } from '@/lib/contacts/memberships'
import { matchesFilter } from '@/lib/segments/segments'
import { AutomationError, resolveStepContent, resumeKey } from './automations'
import { runContext, stepSource } from './context'
import { parseSteps, PRIVATE_WEBHOOK_MESSAGE, webhookUrlAllowed, type AddToListStep, type RemoveFromListStep, type SendStep, type Step, type WebhookStep } from './schemas'

export const STALLED_RUN_MS = 5 * 60_000
// With the queue's 30 second exponential backoff, four attempts keep every gap between them under
// STALLED_RUN_MS, so the stalled-run sweep never starts a second lineage for a webhook that is still retrying.
export const WEBHOOK_STEP_ATTEMPTS = 4
export type RunDeps = { queue: Queue; fetch?: typeof globalThis.fetch }
// The queue's view of the job running this step; without it every webhook failure is the final attempt.
export type JobAttempt = { retryCount: number; retryLimit: number }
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

async function listStep(run: LoadedRun, step: AddToListStep | RemoveFromListStep): Promise<void> {
  const list = await prisma.list.findFirst({ where: { id: step.listId, organizationId: run.organizationId }, select: { id: true } })
  if (!list) throw new AutomationError('list_not_found', 'A list step references a list that no longer exists.')
  if (step.type === 'add_to_list') await subscribeToList(run.organizationId, run.contactId, list.id)
  else await unsubscribeFromList(run.organizationId, run.contactId, list.id)
}

class WebhookStepError extends Error {}

async function webhookStep(run: LoadedRun, step: WebhookStep, stepIndex: number, deps: RunDeps): Promise<void> {
  if (!webhookUrlAllowed(step.url)) throw new AutomationError('webhook_not_allowed', PRIVATE_WEBHOOK_MESSAGE)
  const { contact, automation, event } = run
  // Stable across retries, so a receiver can drop the duplicates at-least-once delivery produces.
  const id = `${run.id}:${stepIndex}`
  const body = JSON.stringify({
    id,
    type: 'automation.webhook',
    createdAt: new Date().toISOString(),
    data: {
      automation: { id: automation.id, name: automation.name },
      run: { id: run.id, stepIndex },
      contact: { id: contact.id, email: contact.email, firstName: contact.firstName, lastName: contact.lastName, status: contact.status, attributes: contact.attributes, tags: contact.tags },
      event: event ? { id: event.id, name: event.name, properties: event.properties, occurredAt: event.occurredAt.toISOString() } : null,
    },
  })
  const headers: Record<string, string> = { 'content-type': 'application/json', 'ravn-event': 'automation.webhook', 'ravn-delivery': id }
  if (step.secret) headers['ravn-signature'] = signPayload(step.secret, body)
  let response: Response
  try {
    // Redirects are not followed: the private-address check only ever saw the configured URL.
    response = await (deps.fetch ?? globalThis.fetch)(step.url, { method: 'POST', headers, body, redirect: 'manual', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  } catch (err) {
    throw new WebhookStepError(err instanceof Error ? err.message : String(err))
  }
  await response.body?.cancel()
  if (response.status < 200 || response.status >= 300) throw new WebhookStepError(`status ${response.status}`)
}

export async function executeRun(runId: string, deps: RunDeps, attempt: JobAttempt = { retryCount: 0, retryLimit: 0 }): Promise<void> {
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
      if (step.type === 'send') await sendStep(run, step, stepIndex, deps)
      else if (step.type === 'webhook') await webhookStep(run, step, stepIndex, deps)
      else await listStep(run, step)
    } catch (err) {
      if (err instanceof SendError || err instanceof AutomationError) return failRun(run.id, `${err.code}: ${err.message}`)
      if (err instanceof WebhookStepError) {
        if (attempt.retryCount + 1 >= Math.min(attempt.retryLimit + 1, WEBHOOK_STEP_ATTEMPTS)) return failRun(run.id, `webhook_failed: ${err.message}`)
        // A run reached through a wait still carries that wait's due time; refreshing it keeps the stalled-run
        // sweep from re-enqueueing a run whose own job is about to retry.
        await prisma.automationRun.updateMany({ where: { id: run.id, state: 'running', stepIndex }, data: { nextAt: new Date() } })
        throw err
      }
      throw err
    }
    // The run exists to mail members of its trigger list, so leaving that list ends it here rather than at the
    // next job, which would otherwise let the steps after this one still send in this job.
    if (step.type === 'remove_from_list' && automation.triggerType === 'list_subscribed' && step.listId === automation.triggerListId) {
      return stopRun(run.id, 'unsubscribed')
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
