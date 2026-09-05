import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { getQueue, type Queue } from '@/lib/queue/queue'

export type TriggerFire = { type: 'event'; name: string; eventId: string } | { type: 'list_subscribed'; listId: string }

export async function startRuns(organizationId: string, contactId: string, fire: TriggerFire, queue: Queue): Promise<string[]> {
  const contact = await prisma.contact.findFirst({ where: { id: contactId, organizationId }, select: { status: true } })
  if (!contact || contact.status === 'bounced' || contact.status === 'complained') return []
  if (fire.type === 'list_subscribed' && contact.status !== 'active') return []
  const automations = await prisma.automation.findMany({
    where:
      fire.type === 'event'
        ? { organizationId, state: 'active', triggerType: 'event', triggerEvent: fire.name }
        : { organizationId, state: 'active', triggerType: 'list_subscribed', triggerListId: fire.listId },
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
