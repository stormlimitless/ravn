import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { createMessage, resolveFrom, SendError } from '@/lib/email/send'
import { audiencePage } from '@/lib/contacts/audience'
import { getSegment } from '@/lib/segments/segments'
import { parseFilter, type Filter } from '@/lib/segments/schemas'
import { campaignView } from '@/lib/api/views'
import { recordWebhookEvent } from '@/lib/webhooks/events'
import { isAbTest, variantFor, variantSubjects } from './ab-test'
import { engagedContactIds, holdsBackUnengaged } from './engaged-first'
import { campaignContext, ensureUnsubscribeLink, listUnsubscribeHeaders } from './content'
import { ensurePostalAddress } from './footer'
import { effectiveRate, reserveSendSlots, slotTimes } from './pacing'
import { EMPTY_STATS, getCampaignStats } from './stats'

export const EXPANSION_PAGE_SIZE = 500
export const CAMPAIGN_SEND_EXPIRY_SECONDS = 6 * 3600
const STALLED_EXPANSION_MS = 10 * 60_000
export type ExpandDeps = { queue: Queue; pageSize?: number; afterPage?: () => Promise<void>; beforeCommit?: () => Promise<void> }

// Thrown when the campaign was cancelled, paused, or had its A/B winner picked (which resets the
// cursor) while this page's transaction was in flight: every page commit checks testWinner is unchanged.
class PageAborted extends Error {}

export async function claimCampaign(campaignId: string, deps: { queue: Queue }): Promise<boolean> {
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { testSubjects: true, testPercent: true, testHours: true } })
  if (!campaign) return false
  const now = new Date()
  const testEndsAt = isAbTest(campaign) ? new Date(now.getTime() + campaign.testHours * 3600_000) : null
  const result = await prisma.campaign.updateMany({ where: { id: campaignId, state: 'scheduled' }, data: { state: 'sending', startedAt: now, testEndsAt } })
  if (result.count === 0) return false
  // If this enqueue is lost, completeSendingCampaigns notices the overdue test and enqueues it again.
  if (testEndsAt) await deps.queue.enqueue('campaign.send', { campaignId }, { startAfter: testEndsAt, expireInSeconds: CAMPAIGN_SEND_EXPIRY_SECONDS })
  return true
}

// One transaction per page: slot reservation, messages and recipient rows commit together, and the email.send jobs are enqueued only after the commit so a worker can never pick up a message that does not exist yet.
export async function expandCampaign(campaignId: string, deps: ExpandDeps): Promise<void> {
  const pageSize = deps.pageSize ?? EXPANSION_PAGE_SIZE
  // Resolved on the first page and reused for the rest: loading it per page would add a query per page
  // and could change mid-expansion. undefined means not yet resolved, null means no segment.
  let segmentFilter: Filter | null | undefined
  for (;;) {
    const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } })
    if (!campaign || campaign.state !== 'sending' || campaign.expansionDone) return
    if (campaign.html === null) throw new Error(`Campaign ${campaignId} has no content snapshot`)
    const html = campaign.html
    const config = await prisma.sesConfiguration.findUnique({ where: { organizationId: campaign.organizationId }, select: { sandbox: true, maxSendRate: true } })
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: campaign.organizationId }, select: { postalAddress: true } })
    const rate = effectiveRate(config)
    if (segmentFilter === undefined) {
      const segment = campaign.segmentId ? await getSegment(campaign.organizationId, campaign.segmentId) : null
      segmentFilter = segment ? parseFilter(segment.filter) : null
    }
    const contacts = await audiencePage({ organizationId: campaign.organizationId, listId: campaign.listId, tagFilter: campaign.tagFilter, segmentFilter }, { after: campaign.expansionCursor, limit: pageSize })
    if (contacts.length === 0) {
      await prisma.campaign.updateMany({ where: { id: campaignId, state: 'sending', testWinner: campaign.testWinner }, data: { expansionDone: true } })
      return
    }
    const source = ensurePostalAddress(ensureUnsubscribeLink({ subject: campaign.subject, html, text: campaign.text }), org.postalAddress)
    const subjects = variantSubjects(campaign)
    // While an A/B test runs, the holdout is passed over here and picked up by the pass after the winner.
    const engaged = holdsBackUnengaged(campaign) ? await engagedContactIds(campaign.organizationId, contacts.map((c) => c.id)) : null
    const assigned = contacts.flatMap((contact) => {
      if (engaged && !engaged.has(contact.id)) return []
      const variant = variantFor(campaign, contact.id)
      return variant === null ? [] : [{ contact, variant }]
    })
    const cursor = contacts[contacts.length - 1].id

    // The sender is the same for every contact, so it is resolved once per page instead of once per message inside the transaction.
    let sender: { from: string; fromName: string | null }
    try {
      sender = await resolveFrom(campaign.organizationId, campaign.from)
    } catch (err) {
      if (!(err instanceof SendError)) throw err
      const aborted = await skipPage(campaign.organizationId, campaignId, campaign.testWinner, assigned.map((a) => a.contact), cursor, `${err.code}: ${err.message}`, contacts.length < pageSize)
      if (aborted) return
      if (deps.afterPage) await deps.afterPage()
      if (contacts.length < pageSize) return
      continue
    }

    let created: Array<{ messageId: string; startAfter: Date }>
    try {
      created = await prisma.$transaction(
        async (tx) => {
          const start = await reserveSendSlots(campaign.organizationId, assigned.length, rate, tx)
          const slots = slotTimes(start, assigned.length, rate)
          const existing = new Set((await tx.campaignRecipient.findMany({ where: { campaignId, contactId: { in: assigned.map((a) => a.contact.id) } }, select: { contactId: true } })).map((r) => r.contactId))
          const created: Array<{ messageId: string; startAfter: Date }> = []
          let skipped = 0
          for (const [i, { contact, variant }] of assigned.entries()) {
            if (existing.has(contact.id)) continue
            const subject = subjects[variant] ?? campaign.subject
            const { data, token } = campaignContext(contact, { ...campaign, subject })
            try {
              const result = await createMessage(
                campaign.organizationId,
                {
                  to: [contact.email],
                  from: campaign.from,
                  fromName: campaign.fromName ?? undefined,
                  replyTo: campaign.replyTo ?? undefined,
                  subject,
                  html: source.html,
                  text: source.text ?? undefined,
                  data,
                  tags: ['campaign', campaignId],
                  idempotencyKey: `campaign:${campaignId}:${contact.id}`,
                },
                { queue: null, db: tx },
                { campaignId, contactId: contact.id, headers: listUnsubscribeHeaders(token, campaign.from), scheduledFor: slots[i], from: sender.from, fromName: sender.fromName, skipSuppressionCheck: true },
              )
              await tx.campaignRecipient.create({ data: { organizationId: campaign.organizationId, campaignId, contactId: contact.id, messageId: result.id, variant } })
              created.push({ messageId: result.id, startAfter: slots[i] })
            } catch (err) {
              if (!(err instanceof SendError)) throw err
              await tx.campaignRecipient.create({ data: { organizationId: campaign.organizationId, campaignId, contactId: contact.id, variant, error: `${err.code}: ${err.message}`.slice(0, 1000) } })
              skipped++
            }
          }
          if (deps.beforeCommit) await deps.beforeCommit()
          const claimed = await tx.campaign.updateMany({
            where: { id: campaignId, state: 'sending', testWinner: campaign.testWinner },
            data: {
              expansionCursor: cursor,
              recipientCount: { increment: created.length },
              skippedCount: { increment: skipped },
              ...(contacts.length < pageSize ? { expansionDone: true } : {}),
            },
          })
          if (claimed.count === 0) throw new PageAborted()
          return created
        },
        { timeout: 120_000, maxWait: 10_000 },
      )
    } catch (err) {
      if (err instanceof PageAborted) return
      throw err
    }

    for (const c of created) await deps.queue.enqueue('email.send', { messageId: c.messageId }, { startAfter: c.startAfter, singletonKey: c.messageId })
    if (deps.afterPage) await deps.afterPage()
    if (contacts.length < pageSize) return
  }
}

// Records a whole page as skipped when the campaign cannot produce any message for it. Returns true when the campaign was cancelled underneath.
async function skipPage(organizationId: string, campaignId: string, testWinner: number | null, contacts: Array<{ id: string }>, cursor: string, error: string, done: boolean): Promise<boolean> {
  try {
    await prisma.$transaction(async (tx) => {
      const existing = new Set((await tx.campaignRecipient.findMany({ where: { campaignId, contactId: { in: contacts.map((c) => c.id) } }, select: { contactId: true } })).map((r) => r.contactId))
      const fresh = contacts.filter((c) => !existing.has(c.id))
      await tx.campaignRecipient.createMany({ data: fresh.map((c) => ({ organizationId, campaignId, contactId: c.id, error: error.slice(0, 1000) })) })
      const claimed = await tx.campaign.updateMany({
        where: { id: campaignId, state: 'sending', testWinner },
        data: { expansionCursor: cursor, skippedCount: { increment: fresh.length }, ...(done ? { expansionDone: true } : {}) },
      })
      if (claimed.count === 0) throw new PageAborted()
    })
  } catch (err) {
    if (err instanceof PageAborted) return true
    throw err
  }
  return false
}

export async function completeCampaignIfDone(campaignId: string): Promise<boolean> {
  // A test whose winner is not chosen yet still owes the holdout its email.
  const campaign = await prisma.campaign.findFirst({ where: { id: campaignId, state: 'sending', expansionDone: true, OR: [{ testPercent: null }, { testSubjects: { isEmpty: true } }, { testWinner: { not: null } }] }, select: { id: true } })
  if (!campaign) return false
  const pending = await prisma.message.count({ where: { campaignId, state: { in: ['queued', 'sending'] } } })
  if (pending > 0) return false
  const result = await prisma.campaign.updateMany({ where: { id: campaignId, state: 'sending' }, data: { state: 'sent', completedAt: new Date() } })
  if (result.count === 0) return false
  try {
    const sent = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } })
    const stats = await getCampaignStats(sent.organizationId, [sent.id])
    await recordWebhookEvent(sent.organizationId, 'campaign.sent', campaignView(sent, stats.get(sent.id) ?? EMPTY_STATS), {})
  } catch (err) {
    console.error('Webhook emit failed', err)
  }
  return true
}

export async function completeSendingCampaigns(organizationId: string, queue: Queue): Promise<void> {
  const campaigns = await prisma.campaign.findMany({ where: { organizationId, state: 'sending', expansionDone: true }, select: { id: true } })
  for (const c of campaigns) await completeCampaignIfDone(c.id)
  // Every committed page bumps updatedAt, so a timestamp that stopped moving means expansion died with its job; the key dedupes repeated sync runs during one stall.
  const stalled = await prisma.campaign.findMany({
    where: { organizationId, state: 'sending', expansionDone: false, updatedAt: { lt: new Date(Date.now() - STALLED_EXPANSION_MS) } },
    select: { id: true, updatedAt: true },
  })
  for (const c of stalled) {
    await queue.enqueue('campaign.send', { campaignId: c.id }, { singletonKey: `${c.id}:resume:${c.updatedAt.toISOString()}`, expireInSeconds: CAMPAIGN_SEND_EXPIRY_SECONDS })
  }
  const overdueTests = await prisma.campaign.findMany({
    where: { organizationId, state: 'sending', testPercent: { not: null }, testSubjects: { isEmpty: false }, testWinner: null, testEndsAt: { lt: new Date(Date.now() - STALLED_EXPANSION_MS) } },
    select: { id: true },
  })
  for (const c of overdueTests) {
    await queue.enqueue('campaign.send', { campaignId: c.id }, { expireInSeconds: CAMPAIGN_SEND_EXPIRY_SECONDS })
  }
}
