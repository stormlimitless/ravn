import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto'
import { prisma } from '@/lib/db/prisma'
import { encryptionKey } from '@/lib/crypto/aes'
import { fireListSubscribed } from '@/lib/automations/triggers'
import { createMessage, SendError } from '@/lib/email/send'
import type { Queue } from '@/lib/queue/queue'
import { subscribeToList, type SubscribeOutcome } from './memberships'

type ConfirmClaims = { contactId: string; listId: string }

function mac(payload: string): string {
  const key = Buffer.from(hkdfSync('sha256', encryptionKey(), '', 'ravn-confirm', 32))
  return createHmac('sha256', key).update(payload).digest('hex')
}

export function signConfirmToken(claims: ConfirmClaims): string {
  const payload = `${claims.contactId}.${claims.listId}`
  return Buffer.from(`${payload}.${mac(payload)}`, 'utf8').toString('base64url')
}

export function verifyConfirmToken(token: string): ConfirmClaims | null {
  if (!token || !/^[A-Za-z0-9_-]+$/.test(token)) return null
  const parts = Buffer.from(token, 'base64url').toString('utf8').split('.')
  if (parts.length !== 3) return null
  const [contactId, listId, given] = parts
  if (!contactId || !listId) return null
  const expected = Buffer.from(mac(`${contactId}.${listId}`), 'utf8')
  const actual = Buffer.from(given, 'utf8')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
  return { contactId, listId }
}

export function confirmUrl(token: string): string {
  return `${(process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/confirm/${token}`
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

function confirmationEmail(listName: string, url: string) {
  const name = escapeHtml(listName)
  return {
    subject: `Confirm your subscription to ${listName}`,
    html: `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#111;max-width:32rem;margin:0 auto;padding:24px"><p>Please confirm that you want to receive email from <strong>${name}</strong>.</p><p><a href="${url}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Confirm subscription</a></p><p style="font-size:12px;color:#666">If you did not sign up, ignore this email and you will not hear from us again.</p></body></html>`,
    text: `Please confirm that you want to receive email from ${listName}:\n\n${url}\n\nIf you did not sign up, ignore this email and you will not hear from us again.`,
  }
}

export type SignupOutcome = SubscribeOutcome | 'pending'

/**
 * A signup from a public form. On a double opt-in list the membership waits as `pending` until the
 * address owner confirms, so nobody can put someone else's address on the list. Confirming is
 * also how someone who unsubscribed earlier gets back on, since it proves fresh consent.
 */
export async function requestSubscription(organizationId: string, contactId: string, listId: string, deps: { queue: Queue }): Promise<SignupOutcome> {
  const list = await prisma.list.findFirst({ where: { id: listId, organizationId } })
  if (!list) return 'previously_unsubscribed'
  if (!list.doubleOptIn) return subscribeToList(organizationId, contactId, listId)

  const contact = await prisma.contact.findFirst({ where: { id: contactId, organizationId }, select: { email: true, status: true } })
  if (!contact || contact.status !== 'active') return 'previously_unsubscribed'
  const existing = await prisma.listMembership.findUnique({ where: { contactId_listId: { contactId, listId } }, select: { status: true } })
  if (existing?.status === 'subscribed') return 'already_subscribed'
  await prisma.listMembership.upsert({
    where: { contactId_listId: { contactId, listId } },
    update: { status: 'pending' },
    create: { organizationId, contactId, listId, status: 'pending' },
  })

  const email = confirmationEmail(list.name, confirmUrl(signConfirmToken({ contactId, listId })))
  try {
    await createMessage(organizationId, { to: [contact.email], ...email, tags: ['confirmation'] }, { queue: deps.queue })
  } catch (err) {
    // The visitor cannot fix a missing sender; the membership stays pending and the operator sees the error in the logs.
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
  if (membership.status !== 'pending' || membership.contact.status !== 'active') return { ok: false }
  const claimed = await prisma.listMembership.updateMany({
    where: { id: membership.id, status: 'pending' },
    data: { status: 'subscribed', subscribedAt: new Date(), unsubscribedAt: null },
  })
  if (claimed.count > 0) await fireListSubscribed(membership.organizationId, claims.contactId, claims.listId)
  return { ok: true, listName: membership.list.name }
}
