import { prisma } from '@/lib/db/prisma'
import { publicUrl, signToken, verifyToken } from '@/lib/crypto/signed-token'
import { ensureUnsubscribeLink, listUnsubscribeHeaders } from '@/lib/campaigns/content'
import { ensurePostalAddress } from '@/lib/campaigns/footer'
import { signUnsubscribeToken, unsubscribeUrl } from '@/lib/campaigns/unsubscribe'
import { noticeEmail } from '@/lib/email/notice'
import { createMessage, resolveFrom, SendError } from '@/lib/email/send'
import type { Queue } from '@/lib/queue/queue'

// Mailing people who stopped reading is what drags a sender's inbox placement down: providers watch
// engagement, and old addresses turn into spam traps. So after enough ignored campaigns a contact
// gets one check-in email, and stops getting campaigns if that is ignored too.

export const SUNSET_CHOICES = [3, 5, 8, 10] as const
export const CHECK_IN_GRACE_DAYS = 7
// The latest campaign needs time to be read before it counts as ignored.
const LATEST_CAMPAIGN_GRACE_DAYS = 3
const BATCH = 500

const days = (n: number) => new Date(Date.now() - n * 86_400_000)

export function signStayToken(contactId: string): string {
  return signToken('stay', [contactId])
}

export function stayUrl(contactId: string): string {
  return publicUrl(`/stay/${signStayToken(contactId)}`)
}

/** Active contacts whose last `count` campaign emails all went out and none was opened or clicked by a person. */
export async function findDormantContacts(organizationId: string, count: number, limit = BATCH): Promise<Array<{ id: string; email: string; listId: string }>> {
  // listId is one list the contact still gets campaigns from; the check-in's unsubscribe link needs one.
  return prisma.$queryRaw<Array<{ id: string; email: string; listId: string }>>`
    SELECT c.id, c.email, lm."listId"
    FROM "Contact" c
    CROSS JOIN LATERAL (
      SELECT m."listId" FROM "ListMembership" m WHERE m."contactId" = c.id AND m.status = 'subscribed' ORDER BY m."subscribedAt" LIMIT 1
    ) lm
    CROSS JOIN LATERAL (
      SELECT array_agg(r.id) AS ids, max(r."createdAt") AS latest, count(*)::int AS n
      FROM (
        SELECT m.id, m."createdAt" FROM "Message" m
        WHERE m."contactId" = c.id AND m."campaignId" IS NOT NULL AND m.state IN ('sent', 'delivered')
        ORDER BY m."createdAt" DESC
        LIMIT ${count}
      ) r
    ) recent
    WHERE c."organizationId" = ${organizationId}
      AND c.status = 'active'
      AND c."checkInSentAt" IS NULL
      AND recent.n = ${count}
      AND recent.latest < ${days(LATEST_CAMPAIGN_GRACE_DAYS)}
      AND NOT EXISTS (
        SELECT 1 FROM "MessageEvent" e
        WHERE e."messageId" = ANY(recent.ids) AND e.type IN ('open', 'click') AND NOT e.automated
      )
    ORDER BY c.id
    LIMIT ${limit}`
}

export async function sendCheckIns(organizationId: string, deps: { queue: Queue }): Promise<number> {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true, sunsetAfter: true, defaultFrom: true, postalAddress: true } })
  // Without a default sender there is nothing to send the check-in from, and retiring contacts nobody asked would be wrong.
  if (!org.sunsetAfter || !org.defaultFrom) return 0
  let sender: { from: string; fromName: string | null }
  try {
    sender = await resolveFrom(organizationId, org.defaultFrom)
  } catch (err) {
    if (err instanceof SendError) return 0
    throw err
  }
  // A bulk message like any campaign, so it carries the same unsubscribe link, headers and postal address.
  const source = ensurePostalAddress(
    ensureUnsubscribeLink(
      noticeEmail({
        subject: 'Do you still want emails from {{orgName}}?',
        intro: 'You have not opened our recent emails, so we are checking before we send more.',
        button: 'Keep me subscribed',
        url: '{{stayUrl}}',
        note: `If you do nothing, {{orgName}} stops sending you campaigns in ${CHECK_IN_GRACE_DAYS} days.`,
      }),
    ),
    org.postalAddress,
  )
  let sent = 0
  for (const contact of await findDormantContacts(organizationId, org.sunsetAfter)) {
    const claimed = await prisma.contact.updateMany({ where: { id: contact.id, status: 'active', checkInSentAt: null }, data: { checkInSentAt: new Date() } })
    if (claimed.count === 0) continue
    // The campaign slot of the token carries the contact id: there is no campaign, and the unsubscribe page only uses it to find a message to note the event on.
    const token = signUnsubscribeToken({ contactId: contact.id, listId: contact.listId, campaignId: contact.id })
    try {
      await createMessage(
        organizationId,
        { to: [contact.email], ...source, text: source.text ?? undefined, data: { orgName: org.name, stayUrl: stayUrl(contact.id), unsubscribeUrl: unsubscribeUrl(token) }, tags: ['check-in'] },
        { queue: deps.queue },
        { contactId: contact.id, from: sender.from, fromName: sender.fromName, headers: listUnsubscribeHeaders(token, sender.from) },
      )
      sent++
    } catch (err) {
      if (!(err instanceof SendError)) throw err
      // A suppressed address is already out of every audience; anything else gets another try next run.
      if (err.code !== 'recipient_suppressed') await prisma.contact.update({ where: { id: contact.id }, data: { checkInSentAt: null } })
    }
  }
  return sent
}

/**
 * Retires contacts whose check-in actually went out and stayed unanswered. One that SES never
 * accepted asked nobody anything, so its contact goes back to waiting for the next run.
 */
export async function retireUnresponsive(organizationId: string): Promise<number> {
  const cutoff = days(CHECK_IN_GRACE_DAYS)
  const retired = await prisma.$executeRaw`
    UPDATE "Contact" c SET status = 'inactive', "updatedAt" = now()
    WHERE c."organizationId" = ${organizationId} AND c.status = 'active' AND c."checkInSentAt" < ${cutoff}
      AND EXISTS (
        SELECT 1 FROM "Message" m
        WHERE m."contactId" = c.id AND 'check-in' = ANY(m.tags) AND m."createdAt" >= c."checkInSentAt" - interval '1 minute'
          AND m.state IN ('sent', 'delivered')
      )`
  await prisma.$executeRaw`
    UPDATE "Contact" c SET "checkInSentAt" = NULL
    WHERE c."organizationId" = ${organizationId} AND c.status = 'active' AND c."checkInSentAt" < ${cutoff}`
  return retired
}

/** A person opened or clicked something: whatever the cleanup decided about them no longer holds. */
export async function markEngaged(organizationId: string, contactId: string): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "Contact" SET status = CASE WHEN status = 'inactive' THEN 'active'::"ContactStatus" ELSE status END, "checkInSentAt" = NULL
    WHERE id = ${contactId} AND "organizationId" = ${organizationId} AND (status = 'inactive' OR "checkInSentAt" IS NOT NULL)`
}

export type StayResult = { ok: true; organizationName: string } | { ok: false }

export async function describeStay(token: string): Promise<StayResult> {
  const ids = verifyToken('stay', token, 1)
  if (!ids) return { ok: false }
  const contact = await prisma.contact.findUnique({ where: { id: ids[0] }, select: { organization: { select: { name: true } } } })
  return contact ? { ok: true, organizationName: contact.organization.name } : { ok: false }
}

export async function staySubscribed(token: string): Promise<StayResult> {
  const ids = verifyToken('stay', token, 1)
  if (!ids) return { ok: false }
  const contact = await prisma.contact.findUnique({ where: { id: ids[0] }, select: { id: true, organizationId: true, organization: { select: { name: true } } } })
  if (!contact) return { ok: false }
  await markEngaged(contact.organizationId, contact.id)
  return { ok: true, organizationName: contact.organization.name }
}

export async function runListCleanup(deps: { queue: Queue }): Promise<void> {
  const orgs = await prisma.organization.findMany({ where: { sunsetAfter: { not: null } }, select: { id: true } })
  for (const org of orgs) {
    try {
      await retireUnresponsive(org.id)
      await sendCheckIns(org.id, deps)
    } catch (err) {
      console.error(`List cleanup failed for organization ${org.id}`, err)
    }
  }
}
