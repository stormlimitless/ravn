import { Prisma, type Automation } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { cursorPage } from '@/lib/api/pagination'
import { renderTemplate, TemplateRenderError } from '@/lib/email/render'
import { resolveFrom, SendError } from '@/lib/email/send'
import { normalizeEmail } from '@/lib/email/suppression'
import { previewRunContext } from '@/lib/campaigns/sample'
import { MAX_TRACKED_SEGMENTS } from '@/lib/segments/membership'
import { SegmentError, trackSegment } from '@/lib/segments/segments'
import { parseSteps, type AutomationInput, type SendStep } from './schemas'

export type AutomationErrorCode =
  | 'not_found'
  | 'invalid_state'
  | 'list_not_found'
  | 'segment_not_found'
  | 'template_not_found'
  | 'invalid_from'
  | 'render_error'
  | 'no_action_step'
  | 'too_many_tracked'
  | 'webhook_not_allowed'
export type RunCounts = { running: number; completed: number; stopped: number; failed: number }
export const EMPTY_RUN_COUNTS: RunCounts = { running: 0, completed: 0, stopped: 0, failed: 0 }

export class AutomationError extends Error {
  constructor(public code: AutomationErrorCode, message: string) {
    super(message)
  }
}

export function resumeKey(run: { id: string; stepIndex: number; nextAt: Date | null }): string {
  return `${run.id}:${run.stepIndex}:resume:${run.nextAt?.toISOString() ?? 'none'}`
}

export const RESUME_PAGE_SIZE = 500

export async function resumeDueRuns(organizationId: string, automationId: string, queue: Queue): Promise<number> {
  let total = 0
  let cursor: string | undefined
  // A horizon taken once bounds the sweep to the runs that were already due when it started; recomputing it
  // per page would let runs created during the sweep keep widening the window it is still walking.
  const dueBefore = new Date()
  for (;;) {
    const due = await prisma.automationRun.findMany({
      where: { organizationId, automationId, state: 'running', nextAt: { lte: dueBefore } },
      select: { id: true, stepIndex: true, nextAt: true },
      orderBy: { id: 'asc' },
      take: RESUME_PAGE_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    })
    for (const run of due) await queue.enqueue('automation.step', { runId: run.id }, { singletonKey: resumeKey(run) })
    total += due.length
    if (due.length < RESUME_PAGE_SIZE) break
    cursor = due[due.length - 1].id
  }
  return total
}

async function assertReferences(organizationId: string, input: AutomationInput) {
  if (input.trigger.type === 'list_subscribed') {
    const list = await prisma.list.findFirst({ where: { id: input.trigger.listId, organizationId }, select: { id: true } })
    if (!list) throw new AutomationError('list_not_found', 'The selected list does not exist.')
  }
  if ('segmentId' in input.trigger) {
    const segment = await prisma.segment.findFirst({ where: { id: input.trigger.segmentId, organizationId }, select: { id: true } })
    if (!segment) throw new AutomationError('segment_not_found', 'The selected segment does not exist.')
  }
  const stepListIds = [...new Set(input.steps.flatMap((s) => (s.type === 'add_to_list' || s.type === 'remove_from_list' ? [s.listId] : [])))]
  if (stepListIds.length > 0) {
    const found = await prisma.list.count({ where: { id: { in: stepListIds }, organizationId } })
    if (found !== stepListIds.length) throw new AutomationError('list_not_found', 'A list step references a list that does not exist.')
  }
  for (const step of input.steps) {
    if (step.type !== 'send' || !step.templateId) continue
    const template = await prisma.template.findFirst({ where: { id: step.templateId, organizationId }, select: { id: true } })
    if (!template) throw new AutomationError('template_not_found', 'A send step references a template that does not exist.')
  }
}

function toData(input: AutomationInput) {
  const steps = input.steps.map((s) => (s.type === 'send' ? { ...s, from: normalizeEmail(s.from), replyTo: s.replyTo ? normalizeEmail(s.replyTo) : null } : s))
  return {
    name: input.name,
    triggerType: input.trigger.type,
    triggerEvent: input.trigger.type === 'event' ? input.trigger.name : null,
    triggerListId: input.trigger.type === 'list_subscribed' ? input.trigger.listId : null,
    triggerSegmentId: 'segmentId' in input.trigger ? input.trigger.segmentId : null,
    steps: steps as Prisma.InputJsonValue,
    reentry: input.reentry,
  }
}

export async function createAutomation(organizationId: string, createdById: string, input: AutomationInput): Promise<Automation> {
  await assertReferences(organizationId, input)
  return prisma.automation.create({ data: { organizationId, createdById, ...toData(input) } })
}

export async function updateAutomation(organizationId: string, id: string, input: AutomationInput): Promise<Automation> {
  const existing = await getAutomation(organizationId, id)
  if (!existing) throw new AutomationError('not_found', 'Automation not found.')
  if (existing.state !== 'draft' && existing.state !== 'paused') throw new AutomationError('invalid_state', 'Only drafts and paused automations can be edited.')
  await assertReferences(organizationId, input)
  const result = await prisma.automation.updateMany({ where: { id, organizationId, state: { in: ['draft', 'paused'] } }, data: toData(input) })
  if (result.count === 0) throw new AutomationError('invalid_state', 'The automation changed while editing; try again.')
  return prisma.automation.findFirstOrThrow({ where: { id, organizationId } })
}

export async function getAutomation(organizationId: string, id: string): Promise<Automation | null> {
  return prisma.automation.findFirst({ where: { id, organizationId } })
}

export async function listAutomations(organizationId: string, opts: { cursor?: string; limit?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.automation.findFirst({ where: { id: opts.cursor, organizationId }, select: { id: true } })
    if (!owned) return { items: [] as Automation[], nextCursor: null }
  }
  const rows = await prisma.automation.findMany({
    where: { organizationId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}

export async function getRunCounts(organizationId: string, ids: string[]): Promise<Map<string, RunCounts>> {
  const map = new Map(ids.map((id) => [id, { ...EMPTY_RUN_COUNTS }]))
  if (ids.length === 0) return map
  const rows = await prisma.automationRun.groupBy({ by: ['automationId', 'state'], where: { organizationId, automationId: { in: ids } }, _count: { _all: true } })
  for (const row of rows) map.get(row.automationId)![row.state] = row._count._all
  return map
}

export async function resolveStepContent(organizationId: string, step: SendStep): Promise<{ subject: string; html: string; text: string | null }> {
  if (!step.templateId) return { subject: step.subject, html: step.html ?? '', text: step.text ?? null }
  const template = await prisma.template.findFirst({ where: { id: step.templateId, organizationId }, include: { currentVersion: true } })
  if (!template?.currentVersion) throw new AutomationError('template_not_found', 'A send step references a template that no longer exists.')
  return { subject: step.subject, html: template.currentVersion.html, text: template.currentVersion.text }
}

export async function validateForActivation(organizationId: string, automation: Automation): Promise<void> {
  const steps = parseSteps(automation.steps)
  if (!steps.some((s) => s.type !== 'wait' && s.type !== 'branch' && s.type !== 'exit')) {
    throw new AutomationError('no_action_step', 'Add at least one send, list or webhook step before activating.')
  }
  const sends = steps.filter((s): s is SendStep => s.type === 'send')
  const context = previewRunContext({ name: automation.name }, automation.triggerEvent)
  for (const step of sends) {
    try {
      await resolveFrom(organizationId, step.from)
    } catch (err) {
      if (err instanceof SendError) throw new AutomationError('invalid_from', err.message)
      throw err
    }
    const content = await resolveStepContent(organizationId, step)
    try {
      renderTemplate(content, context)
    } catch (err) {
      if (err instanceof TemplateRenderError) throw new AutomationError('render_error', err.message)
      throw err
    }
  }
}

// A segment trigger only fires for a segment whose membership is maintained, so activating turns tracking
// on. At the cap, refusing is honest: activating would produce an automation that can never start a run.
async function startTracking(organizationId: string, segmentId: string) {
  try {
    await trackSegment(organizationId, segmentId, true)
  } catch (err) {
    if (err instanceof SegmentError && err.code === 'too_many_tracked') {
      throw new AutomationError('too_many_tracked', `This segment is not tracked and you are already tracking ${MAX_TRACKED_SEGMENTS}. Stop tracking another segment first.`)
    }
    if (err instanceof SegmentError && err.code === 'not_found') throw new AutomationError('segment_not_found', 'The selected segment does not exist.')
    throw err
  }
}

export async function activateAutomation(organizationId: string, id: string, deps: { queue: Queue }): Promise<Automation> {
  const automation = await getAutomation(organizationId, id)
  if (!automation) throw new AutomationError('not_found', 'Automation not found.')
  if (automation.state !== 'draft' && automation.state !== 'paused') throw new AutomationError('invalid_state', 'Only drafts and paused automations can be activated.')
  await validateForActivation(organizationId, automation)
  // Before the state change, so an automation that cannot be fed is refused rather than activated into
  // a segment nobody is sweeping.
  if (automation.triggerSegmentId) await startTracking(organizationId, automation.triggerSegmentId)
  const claimed = await prisma.automation.updateMany({
    where: { id, organizationId, state: { in: ['draft', 'paused'] }, updatedAt: automation.updatedAt },
    data: { state: 'active', activatedAt: automation.activatedAt ?? new Date() },
  })
  if (claimed.count === 0) throw new AutomationError('invalid_state', 'The automation changed while activating; try again.')
  await resumeDueRuns(organizationId, id, deps.queue)
  return prisma.automation.findFirstOrThrow({ where: { id, organizationId } })
}

export async function pauseAutomation(organizationId: string, id: string): Promise<Automation> {
  const result = await prisma.automation.updateMany({ where: { id, organizationId, state: 'active' }, data: { state: 'paused' } })
  if (result.count === 0) {
    if (!(await getAutomation(organizationId, id))) throw new AutomationError('not_found', 'Automation not found.')
    throw new AutomationError('invalid_state', 'Only active automations can be paused.')
  }
  return prisma.automation.findFirstOrThrow({ where: { id, organizationId } })
}

export async function archiveAutomation(organizationId: string, id: string): Promise<Automation> {
  const now = new Date()
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.automation.updateMany({ where: { id, organizationId, state: { in: ['draft', 'active', 'paused'] } }, data: { state: 'archived' } })
    if (claimed.count === 0) {
      if (!(await tx.automation.findFirst({ where: { id, organizationId }, select: { id: true } }))) throw new AutomationError('not_found', 'Automation not found.')
      throw new AutomationError('invalid_state', 'The automation is already archived.')
    }
  })
  // The automation is already archived above, so no new run can be picked up while this page-by-page sweep runs.
  for (;;) {
    const batch = await prisma.automationRun.findMany({ where: { organizationId, automationId: id, state: 'running' }, select: { id: true }, take: RESUME_PAGE_SIZE })
    if (batch.length === 0) break
    // Still guarded on running: an executeRun already in flight when the archive committed can complete or
    // fail a run between the read above and this write, and it has already emitted that run's webhook.
    await prisma.automationRun.updateMany({
      where: { id: { in: batch.map((r) => r.id) }, organizationId, state: 'running' },
      data: { state: 'stopped', stopReason: 'automation_archived', finishedAt: now },
    })
    if (batch.length < RESUME_PAGE_SIZE) break
  }
  return prisma.automation.findFirstOrThrow({ where: { id, organizationId } })
}
