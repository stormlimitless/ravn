import type { MessageEventType, Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { addSuppression } from '@/lib/email/suppression'
import { MESSAGE_SUMMARY } from '@/lib/api/views'
import { recordWebhookEvent } from '@/lib/webhooks/events'
import type { WebhookEventType } from '@/lib/webhooks/schemas'
import { checkCampaignHealth } from '@/lib/campaigns/pause'
import { markEngaged } from '@/lib/contacts/list-cleanup'
import { isAutomatedEngagement } from './automated'

export type ParsedSesEvent = {
  type: MessageEventType
  ravnMessageId: string | null
  sesMessageId: string
  occurredAt: Date
  recipients: string[]
  bounceType?: 'Permanent' | 'Transient' | 'Undetermined'
  sentAt?: Date | null
  payload: unknown
}

const TYPE_MAP: Record<string, MessageEventType> = {
  Send: 'send',
  Delivery: 'delivery',
  Bounce: 'bounce',
  Complaint: 'complaint',
  Reject: 'reject',
  Open: 'open',
  Click: 'click',
  'Rendering Failure': 'renderingFailure',
  RenderingFailure: 'renderingFailure',
}

type RawEvent = {
  eventType?: string
  mail?: { messageId?: string; timestamp?: string; destination?: string[]; tags?: Record<string, string[]> }
  bounce?: { bounceType?: string; bouncedRecipients?: Array<{ emailAddress: string }>; timestamp?: string }
  complaint?: { complainedRecipients?: Array<{ emailAddress: string }>; timestamp?: string }
  delivery?: { recipients?: string[]; timestamp?: string }
  open?: { timestamp?: string }
  click?: { timestamp?: string }
}

export function parseSesEvent(json: string): ParsedSesEvent | null {
  let raw: RawEvent
  try {
    raw = JSON.parse(json)
  } catch {
    return null
  }
  const type = raw.eventType ? TYPE_MAP[raw.eventType] : undefined
  const sesMessageId = raw.mail?.messageId
  if (!type || !sesMessageId) return null

  const specific = raw.bounce ?? raw.complaint ?? raw.delivery ?? raw.open ?? raw.click
  const occurredAt = new Date(specific?.timestamp ?? raw.mail?.timestamp ?? Date.now())
  const sentAt = raw.mail?.timestamp ? new Date(raw.mail.timestamp) : null
  const recipients =
    raw.bounce?.bouncedRecipients?.map((r) => r.emailAddress) ??
    raw.complaint?.complainedRecipients?.map((r) => r.emailAddress) ??
    raw.delivery?.recipients ??
    raw.mail?.destination ??
    []

  return {
    type,
    ravnMessageId: raw.mail?.tags?.ravn_message_id?.[0] ?? null,
    sesMessageId,
    occurredAt: Number.isNaN(occurredAt.getTime()) ? new Date() : occurredAt,
    recipients,
    bounceType: raw.bounce?.bounceType as ParsedSesEvent['bounceType'],
    sentAt: sentAt && !Number.isNaN(sentAt.getTime()) ? sentAt : null,
    payload: raw,
  }
}

const TERMINAL_STATES = new Set(['bounced', 'complained', 'failed'])

export async function applySesEvent(organizationId: string, event: ParsedSesEvent): Promise<'applied' | 'unmatched'> {
  // A tag naming no message must stay unmatched, not silently cross-match by sesMessageId.
  const message = event.ravnMessageId
    ? await prisma.message.findFirst({ where: { id: event.ravnMessageId, organizationId } })
    : await prisma.message.findFirst({ where: { sesMessageId: event.sesMessageId, organizationId } })
  if (!message) return 'unmatched'

  const automated = isAutomatedEngagement(event, message.deliveredAt ?? event.sentAt ?? null)
  await prisma.$transaction(async (tx) => {
    await tx.messageEvent.create({ data: { messageId: message.id, type: event.type, payload: event.payload as Prisma.InputJsonValue, occurredAt: event.occurredAt, automated } })

    const canAdvance = !TERMINAL_STATES.has(message.state)
    if (event.type === 'delivery' && canAdvance && message.state !== 'delivered') {
      await tx.message.update({ where: { id: message.id }, data: { state: 'delivered', deliveredAt: event.occurredAt } })
    } else if (event.type === 'bounce' && event.bounceType === 'Permanent') {
      if (canAdvance) await tx.message.update({ where: { id: message.id }, data: { state: 'bounced' } })
      for (const r of event.recipients) await addSuppression(organizationId, r, 'hardBounce', message.id, tx)
      if (message.contactId) await tx.contact.updateMany({ where: { id: message.contactId, organizationId, status: { in: ['active', 'inactive'] } }, data: { status: 'bounced' } })
    } else if (event.type === 'complaint') {
      if (message.state !== 'failed') await tx.message.update({ where: { id: message.id }, data: { state: 'complained' } })
      for (const r of event.recipients) await addSuppression(organizationId, r, 'complaint', message.id, tx)
      if (message.contactId) await tx.contact.updateMany({ where: { id: message.contactId, organizationId, status: { in: ['active', 'inactive'] } }, data: { status: 'complained' } })
    } else if ((event.type === 'reject' || event.type === 'renderingFailure') && canAdvance) {
      await tx.message.update({ where: { id: message.id }, data: { state: 'failed', failedAt: event.occurredAt, error: event.type } })
    }
  })
  await emitMessageWebhook(organizationId, message.id, event.type, event.occurredAt, automated, event.payload)
  // The event is committed; a failure below must not make the job retry and record it twice.
  try {
    if (message.contactId && !automated && (event.type === 'open' || event.type === 'click')) await markEngaged(organizationId, message.contactId)
    const hurtsReputation = (event.type === 'bounce' && event.bounceType === 'Permanent') || event.type === 'complaint'
    if (message.campaignId && hurtsReputation) await checkCampaignHealth(organizationId, message.campaignId)
  } catch (err) {
    console.error('Post-event follow-up failed', err)
  }
  return 'applied'
}

// The summary read is deferred into the thunk so it (and any failure it can throw) stays inside
// this try: nothing here can escape and roll back the retry-idempotency the caller relies on.
async function emitMessageWebhook(organizationId: string, messageId: string, type: MessageEventType, occurredAt: Date, automated: boolean, payload: unknown): Promise<void> {
  try {
    await recordWebhookEvent(
      organizationId,
      `message.${type}` as WebhookEventType,
      async () => ({ message: await prisma.message.findUnique({ where: { id: messageId }, select: MESSAGE_SUMMARY }), occurredAt: occurredAt.toISOString(), automated, payload }),
      {},
    )
  } catch (err) {
    console.error('Webhook emit failed', err)
  }
}
