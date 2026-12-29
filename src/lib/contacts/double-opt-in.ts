import { prisma } from '@/lib/db/prisma'
import { publicUrl, signToken, verifyToken } from '@/lib/crypto/signed-token'
import { fireListSubscribed } from '@/lib/automations/triggers'
import { createMessage, SendError } from '@/lib/email/send'
import { noticeEmail } from '@/lib/email/notice'
import type { Queue } from '@/lib/queue/queue'
import { markEngaged } from './list-cleanup'
import { subscribeToList, type SubscribeOutcome } from './memberships'

type ConfirmClaims = { contactId: string; listId: string }

export const CONFIRM_TTL_MS = 7 * 86_400_000
const RESEND_AFTER_MS = 86_400_000

// The issue time is signed in: a confirmation link is consent for now, not a key that can put
// someone back on the list years after they unsubscribed again.
export function signConfirmToken(claims: ConfirmClaims, issuedAt = new Date()): string {
  return signToken('confirm', [claims.contactId, claims.listId, issuedAt.getTime().toString(36)])
}

export function verifyConfirmToken(token: string, now = Date.now()): ConfirmClaims | null {
  const ids = verifyToken('confirm', token, 3)
  if (!ids) return null
  const issuedAt = parseInt(ids[2], 36)
  if (!Number.isFinite(issuedAt) || now - issuedAt > CONFIRM_TTL_MS || issuedAt - now > 60_000) return null
  return { contactId: ids[0], listId: ids[1] }
}

export function confirmUrl(token: string): string {
  return publicUrl(`/confirm/${token}`)
}

export type SignupOutcome = SubscribeOutcome | 'pending'

/**
 * A signup from a public form. On a double opt-in list nobody joins until the address owner
 * confirms, so a stranger cannot put someone else's address on the list. An unsubscribed
 * membership stays unsubscribed until then too: the form proves nothing about who filled it in.
 */
export async function requestSubscription(organizationId: string, contactId: string, listId: string, deps: { queue: Queue }): Promise<SignupOutcome> {
  const list = await prisma.list.findFirst({ where: { id: listId, organizationId } })
  if (!list) throw new Error(`List ${listId} not found`)
  if (!list.doubleOptIn) return subscribeToList(organizationId, contactId, listId)

  const contact = await prisma.contact.findFirst({ where: { id: contactId, organizationId }, select: { email: true, status: true } })
  if (!contact || contact.status !== 'active') return 'previously_unsubscribed'
  const existing = await prisma.listMembership.findUnique({ where: { contactId_listId: { contactId, listId } } })
  if (existing?.status === 'subscribed') return 'already_subscribed'
  if (existing?.confirmationSentAt && Date.now() - existing.confirmationSentAt.getTime() < RESEND_AFTER_MS) return 'pending'

  const now = new Date()
  if (existing) await prisma.listMembership.update({ where: { id: existing.id }, data: { confirmationSentAt: now } })
  else await prisma.listMembership.create({ data: { organizationId, contactId, listId, status: 'pending', confirmationSentAt: now } })

  const email = noticeEmail({
    subject: 'Confirm your subscription to {{listName}}',
    intro: 'Please confirm that you want to receive email from <strong>{{listName}}</strong>.',
    button: 'Confirm subscription',
    url: confirmUrl(signConfirmToken({ contactId, listId }, now)),
    note: 'If you did not sign up, ignore this email and you will not hear from us again.',
  })
  try {
    await createMessage(organizationId, { to: [contact.email], ...email, data: { listName: list.name }, tags: ['confirmation'] }, { queue: deps.queue })
  } catch (err) {
    // The visitor cannot fix a missing sender; the membership waits and the operator sees the error in the logs.
    if (!(err instanceof SendError)) throw err
    console.error(`Confirmation email for list ${listId} failed: ${err.message}`)
  }
  return 'pending'
}

export type ConfirmResult = { ok: true; listName: string } | { ok: false }

export async function describeConfirmation(token: string): Promise<ConfirmResult> {
  const claims = verifyConfirmToken(token)
  if (!claims) return { ok: false }
  const list = await prisma.list.findUnique({ where: { id: claims.listId }, select: { name: true } })
  return list ? { ok: true, listName: list.name } : { ok: false }
}

export async function confirmSubscription(token: string): Promise<ConfirmResult> {
  const claims = verifyConfirmToken(token)
  if (!claims) return { ok: false }
  const membership = await prisma.listMembership.findUnique({ where: { contactId_listId: claims }, include: { list: { select: { name: true } }, contact: { select: { status: true } } } })
  if (!membership) return { ok: false }
  if (membership.status === 'subscribed') return { ok: true, listName: membership.list.name }
  if (membership.contact.status !== 'active' && membership.contact.status !== 'inactive') return { ok: false }
  const claimed = await prisma.listMembership.updateMany({
    where: { id: membership.id, status: { in: ['pending', 'unsubscribed'] } },
    data: { status: 'subscribed', subscribedAt: new Date(), unsubscribedAt: null, confirmationSentAt: null },
  })
  await markEngaged(membership.organizationId, claims.contactId)
  if (claimed.count > 0) await fireListSubscribed(membership.organizationId, claims.contactId, claims.listId)
  return { ok: true, listName: membership.list.name }
}
