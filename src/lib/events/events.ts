import { z } from 'zod'
import { Prisma, type Event } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { cursorPage } from '@/lib/api/pagination'
import { normalizeEmail } from '@/lib/email/suppression'
import { upsertContact } from '@/lib/contacts/contacts'
import type { Queue } from '@/lib/queue/queue'
import { startRuns } from '@/lib/automations/triggers'
import { EVENT_NAME } from './name'

export { EVENT_NAME }
export const MAX_PROPERTIES_BYTES = 16_384

export const EventInputSchema = z.object({
  email: z.email().max(320),
  name: z.string().regex(EVENT_NAME, 'Event names are lowercase letters, digits, underscores and dots, starting with a letter'),
  properties: z
    .record(z.string(), z.unknown())
    .default({})
    .refine((p) => JSON.stringify(p).length <= MAX_PROPERTIES_BYTES, 'Properties must be at most 16 KB'),
  occurredAt: z.coerce.date().optional(),
  idempotencyKey: z.string().min(1).max(200).optional(),
})

export type EventInput = z.infer<typeof EventInputSchema>

async function replay(organizationId: string, idempotencyKey: string) {
  return prisma.event.findUnique({ where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } } })
}

// A prior attempt may have committed the event but failed to dispatch (queue error, crash). Re-fire on replay
// unless a run already references this event, so an `always` automation does not open a second sequence.
async function refireIfUnstarted(organizationId: string, event: Event, queue: Queue): Promise<void> {
  const started = await prisma.automationRun.count({ where: { eventId: event.id } })
  if (started === 0) await startRuns(organizationId, event.contactId, { type: 'event', name: event.name, eventId: event.id }, queue)
}

export async function recordEvent(organizationId: string, input: EventInput, deps: { queue: Queue }): Promise<{ event: Event; created: boolean }> {
  if (input.idempotencyKey) {
    const existing = await replay(organizationId, input.idempotencyKey)
    if (existing) {
      await refireIfUnstarted(organizationId, existing, deps.queue)
      return { event: existing, created: false }
    }
  }
  const { contact } = await upsertContact(organizationId, { email: normalizeEmail(input.email), source: 'api' })
  try {
    const event = await prisma.event.create({
      data: {
        organizationId,
        contactId: contact.id,
        name: input.name,
        properties: input.properties as Prisma.InputJsonValue,
        idempotencyKey: input.idempotencyKey ?? null,
        occurredAt: input.occurredAt ?? new Date(),
      },
    })
    await startRuns(organizationId, contact.id, { type: 'event', name: event.name, eventId: event.id }, deps.queue)
    return { event, created: true }
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' && input.idempotencyKey) {
      const existing = await replay(organizationId, input.idempotencyKey)
      if (existing) {
        await refireIfUnstarted(organizationId, existing, deps.queue)
        return { event: existing, created: false }
      }
    }
    throw err
  }
}

export type EventFilter = { email?: string; name?: string; since?: Date; until?: Date; cursor?: string; limit?: number }

export async function listEvents(organizationId: string, opts: EventFilter = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.event.findFirst({ where: { id: opts.cursor, organizationId }, select: { id: true } })
    if (!owned) return { items: [] as Array<Event & { contact: { email: string } }>, nextCursor: null }
  }
  const rows = await prisma.event.findMany({
    where: {
      organizationId,
      ...(opts.name ? { name: opts.name } : {}),
      ...(opts.email ? { contact: { email: normalizeEmail(opts.email) } } : {}),
      ...(opts.since || opts.until ? { occurredAt: { ...(opts.since ? { gte: opts.since } : {}), ...(opts.until ? { lte: opts.until } : {}) } } : {}),
    },
    include: { contact: { select: { email: true } } },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}

export async function listContactEvents(organizationId: string, contactId: string, limit = 50): Promise<Event[]> {
  return prisma.event.findMany({ where: { organizationId, contactId }, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], take: limit })
}
