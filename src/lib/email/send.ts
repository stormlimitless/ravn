import { z } from 'zod'
import { Prisma, type MessageState } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { renderTemplate, TemplateRenderError } from './render'
import { getTemplate } from './templates'
import { findSuppressed, normalizeEmail } from './suppression'
import { addressMatchesIdentity } from './addresses'
import { EVENT_NAME, MAX_PROPERTIES_BYTES } from '@/lib/events/name'

const address = z.email().max(320)
const addressList = z.union([address, z.array(address).min(1)]).transform((v) => (Array.isArray(v) ? v : [v]))
const addressListOptional = z.union([address, z.array(address)]).transform((v) => (Array.isArray(v) ? v : [v]))

export const SendInputSchema = z
  .object({
    to: addressList,
    cc: addressListOptional.optional(),
    bcc: addressListOptional.optional(),
    from: address.optional(),
    fromName: z.string().max(100).optional(),
    replyTo: address.optional(),
    template: z.string().min(1).max(100).optional(),
    data: z.record(z.string(), z.unknown()).optional(),
    subject: z.string().min(1).max(998).optional(),
    html: z.string().min(1).max(2_000_000).optional(),
    text: z.string().max(2_000_000).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    tags: z.array(z.string().min(1).max(64)).max(10).optional(),
    idempotencyKey: z.string().min(1).max(200).optional(),
    event: z
      .object({
        name: z.string().regex(EVENT_NAME, 'Event names are lowercase letters, digits, underscores and dots, starting with a letter'),
        properties: z
          .record(z.string(), z.unknown())
          .optional()
          .refine((p) => p === undefined || JSON.stringify(p).length <= MAX_PROPERTIES_BYTES, 'Properties must be at most 16 KB'),
      })
      .optional(),
  })
  .superRefine((v, ctx) => {
    const hasTemplate = v.template !== undefined
    const hasRaw = v.subject !== undefined && v.html !== undefined
    if (hasTemplate === hasRaw) ctx.addIssue({ code: 'custom', message: 'Provide either template (+ data) or subject + html', path: ['template'] })
    const total = v.to.length + (v.cc?.length ?? 0) + (v.bcc?.length ?? 0)
    if (total > 50) ctx.addIssue({ code: 'custom', message: 'At most 50 recipients per message', path: ['to'] })
  })

export type SendInput = z.infer<typeof SendInputSchema>

export type SendErrorCode = 'validation_error' | 'template_not_found' | 'template_render_error' | 'recipient_suppressed' | 'no_sending_identity' | 'invalid_from'

export class SendError extends Error {
  constructor(public code: SendErrorCode, public status: number, message: string, public details?: unknown) {
    super(message)
  }
}

export type MessageDb = Prisma.TransactionClient | typeof prisma
export type CreateMessageDeps = { queue: Queue | null; db?: MessageDb }
export type MessageLink = {
  contactId: string
  from: string
  fromName: string | null
  campaignId?: string
  automationRunId?: string
  headers?: Record<string, string>
  scheduledFor?: Date
  skipSuppressionCheck?: boolean
}

export async function resolveFrom(organizationId: string, from?: string): Promise<{ from: string; fromName: string | null }> {
  const [identities, org] = await Promise.all([
    prisma.sendingIdentity.findMany({ where: { organizationId, status: 'verified' }, select: { type: true, value: true } }),
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { defaultFrom: true, defaultFromName: true } }),
  ])
  if (identities.length === 0) throw new SendError('no_sending_identity', 422, 'No verified sending identity. Verify a domain or email address first.')
  const candidate = from ?? org.defaultFrom
  if (!candidate) throw new SendError('invalid_from', 422, 'No from address given and no default from address configured.')
  if (!identities.some((i) => addressMatchesIdentity(candidate, i))) {
    throw new SendError('invalid_from', 422, `From address ${candidate} does not belong to a verified identity.`)
  }
  return { from: candidate, fromName: from ? null : org.defaultFromName }
}

export async function createMessage(organizationId: string, input: SendInput, deps: CreateMessageDeps, link?: MessageLink) {
  const db = deps.db ?? prisma
  if (input.idempotencyKey) {
    const existing = await db.message.findUnique({
      where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: input.idempotencyKey } },
      select: { id: true, state: true },
    })
    if (existing) return { id: existing.id, state: existing.state as MessageState, replayed: true }
  }

  const resolved = link ? { from: link.from, fromName: link.fromName } : await resolveFrom(organizationId, input.from)
  const fromName = input.fromName ?? resolved.fromName

  let templateVersionId: string | null = null
  let source: { subject: string; html: string; text?: string | null }
  if (input.template) {
    const template = await getTemplate(organizationId, input.template)
    if (!template) throw new SendError('template_not_found', 404, `Template "${input.template}" not found.`)
    templateVersionId = template.currentVersion.id
    source = template.currentVersion
  } else {
    source = { subject: input.subject!, html: input.html!, text: input.text }
  }

  let rendered
  try {
    rendered = renderTemplate(source, input.data ?? {})
  } catch (e) {
    if (e instanceof TemplateRenderError) throw new SendError('template_render_error', 422, e.message, e.details)
    throw e
  }

  const to = input.to.map(normalizeEmail)
  const cc = (input.cc ?? []).map(normalizeEmail)
  const bcc = (input.bcc ?? []).map(normalizeEmail)
  // Campaign audiences already exclude suppressed emails, so expansion opts out of the per-contact lookup; the send handler checks again.
  if (!link?.skipSuppressionCheck) {
    const suppressed = await findSuppressed(organizationId, [...to, ...cc, ...bcc])
    if (suppressed.length > 0) throw new SendError('recipient_suppressed', 422, 'One or more recipients are suppressed.', { suppressed })
  }

  let message: { id: string; state: MessageState }
  try {
    message = await db.message.create({
      data: {
        organizationId,
        templateVersionId,
        idempotencyKey: input.idempotencyKey ?? null,
        to,
        cc,
        bcc,
        from: normalizeEmail(resolved.from),
        fromName,
        replyTo: input.replyTo ?? null,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
        tags: input.tags ?? [],
        campaignId: link?.campaignId ?? null,
        contactId: link?.contactId ?? null,
        automationRunId: link?.automationRunId ?? null,
        headers: (link?.headers ?? undefined) as Prisma.InputJsonValue | undefined,
        scheduledFor: link?.scheduledFor ?? null,
      },
      select: { id: true, state: true },
    })
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && input.idempotencyKey) {
      const existing = await db.message.findUniqueOrThrow({
        where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: input.idempotencyKey } },
        select: { id: true, state: true },
      })
      return { id: existing.id, state: existing.state, replayed: true }
    }
    throw e
  }

  if (deps.queue) {
    try {
      await deps.queue.enqueue('email.send', { messageId: message.id })
    } catch (e) {
      await db.message.update({ where: { id: message.id }, data: { state: 'failed', failedAt: new Date(), error: `enqueue_failed: ${e instanceof Error ? e.message : String(e)}` } })
      throw e
    }
  }

  return { id: message.id, state: message.state as MessageState, replayed: false }
}
