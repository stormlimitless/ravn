import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { getQueue, type Queue } from '@/lib/queue/queue'

export type TriggerFire =
  | { type: 'event'; name: string; eventId: string }
  | { type: 'list_subscribed'; listId: string }
  | { type: 'segment_entered'; segmentId: string }
  | { type: 'segment_exited'; segmentId: string }

function listeningFor(organizationId: string, fire: TriggerFire) {
  switch (fire.type) {
    case 'event':
      return { organizationId, state: 'active', triggerType: 'event', triggerEvent: fire.name } as const
    case 'list_subscribed':
      return { organizationId, state: 'active', triggerType: 'list_subscribed', triggerListId: fire.listId } as const
    default:
      return { organizationId, state: 'active', triggerType: fire.type, triggerSegmentId: fire.segmentId } as const
  }
}

export async function startRuns(organizationId: string, contactId: string, fire: TriggerFire, queue: Queue): Promise<string[]> {
  const contact = await prisma.contact.findFirst({ where: { id: contactId, organizationId }, select: { status: true } })
  if (!contact || contact.status === 'bounced' || contact.status === 'complained') return []
  // Leaving a segment is what a lapsed-contact automation is for, so only entry carries the active-only rule.
  if ((fire.type === 'list_subscribed' || fire.type === 'segment_entered') && contact.status !== 'active') return []
  const automations = await prisma.automation.findMany({
    where: listeningFor(organizationId, fire),
    select: { id: true, steps: true, reentry: true },
  })
  const started: string[] = []
  for (const automation of automations) {
    let sequence = 0
    if (automation.reentry === 'always') {
      const previous = await prisma.automationRun.findMany({ where: { automationId: automation.id, contactId }, select: { state: true } })
      if (previous.some((r) => r.state === 'running')) continue
      sequence = previous.length
    }
    let runId: string
    try {
      const run = await prisma.automationRun.create({
        data: {
          organizationId,
          automationId: automation.id,
          contactId,
          eventId: fire.type === 'event' ? fire.eventId : null,
          sequence,
          stepsSnapshot: automation.steps as Prisma.InputJsonValue,
          nextAt: new Date(),
        },
        select: { id: true },
      })
      runId = run.id
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue
      throw err
    }
    await queue.enqueue('automation.step', { runId }, { singletonKey: `${runId}:0` })
    started.push(runId)
  }
  return started
}

// The membership helpers have no queue of their own; the count check keeps every code path without automations away from the queue.
export async function fireListSubscribed(organizationId: string, contactId: string, listId: string): Promise<void> {
  const listening = await prisma.automation.count({ where: { organizationId, state: 'active', triggerType: 'list_subscribed', triggerListId: listId } })
  if (listening === 0) return
  await startRuns(organizationId, contactId, { type: 'list_subscribed', listId }, await getQueue())
}
