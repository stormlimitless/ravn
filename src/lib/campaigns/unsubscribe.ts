import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto'
import { prisma } from '@/lib/db/prisma'
import { encryptionKey } from '@/lib/crypto/aes'
import { getQueue } from '@/lib/queue/queue'
import { MESSAGE_SUMMARY } from '@/lib/api/views'
import { recordWebhookEvent } from '@/lib/webhooks/events'

export type UnsubscribeClaims = { contactId: string; listId: string; campaignId: string }
export type UnsubscribeResult = { ok: true; listName: string } | { ok: false }

function key(): Buffer {
  return Buffer.from(hkdfSync('sha256', encryptionKey(), '', 'ravn-unsubscribe', 32))
}

function mac(payload: string): string {
  return createHmac('sha256', key()).update(payload).digest('hex')
}

export function signUnsubscribeToken(claims: UnsubscribeClaims): string {
  const payload = `${claims.contactId}.${claims.listId}.${claims.campaignId}`
  return Buffer.from(`${payload}.${mac(payload)}`, 'utf8').toString('base64url')
}

export function verifyUnsubscribeToken(token: string): UnsubscribeClaims | null {
  if (!token || !/^[A-Za-z0-9_-]+$/.test(token)) return null
  const parts = Buffer.from(token, 'base64url').toString('utf8').split('.')
  if (parts.length !== 4) return null
  const [contactId, listId, campaignId, given] = parts
  if (!contactId || !listId || !campaignId) return null
  const expected = Buffer.from(mac(`${contactId}.${listId}.${campaignId}`), 'utf8')
  const actual = Buffer.from(given, 'utf8')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
  return { contactId, listId, campaignId }
}

export function unsubscribeUrl(token: string): string {
  return `${(process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/u/${token}`
}

async function resolve(token: string) {
  const claims = verifyUnsubscribeToken(token)
  if (!claims) return null
  const contact = await prisma.contact.findUnique({ where: { id: claims.contactId } })
  if (!contact) return null
  const list = await prisma.list.findFirst({ where: { id: claims.listId, organizationId: contact.organizationId } })
  if (!list) return null
  return { claims, contact, list }
}

export async function describeUnsubscribe(token: string): Promise<UnsubscribeResult> {
  const resolved = await resolve(token)
  return resolved ? { ok: true, listName: resolved.list.name } : { ok: false }
}

export async function applyUnsubscribe(token: string, scope: 'list' | 'all'): Promise<UnsubscribeResult> {
  const resolved = await resolve(token)
  if (!resolved) return { ok: false }
  const { claims, contact, list } = resolved
  let unsubscribedMessageId: string | null = null
  await prisma.$transaction(async (tx) => {
    const membership = await tx.listMembership.updateMany({
      where: { organizationId: contact.organizationId, contactId: contact.id, status: 'subscribed', ...(scope === 'list' ? { listId: list.id } : {}) },
      data: { status: 'unsubscribed', unsubscribedAt: new Date() },
    })
    let changed = membership.count > 0
    if (scope === 'all' && contact.status !== 'unsubscribed') {
      await tx.contact.update({ where: { id: contact.id }, data: { status: 'unsubscribed' } })
      changed = true
    }
    if (!changed) return
    const message = await tx.message.findFirst({
      where: { organizationId: contact.organizationId, contactId: contact.id, OR: [{ campaignId: claims.campaignId }, { automationRunId: claims.campaignId }] },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    })
    if (message) {
      await tx.messageEvent.create({ data: { messageId: message.id, type: 'unsubscribe', payload: { scope, listId: list.id }, occurredAt: new Date() } })
      unsubscribedMessageId = message.id
    }
  })
  if (unsubscribedMessageId) {
    try {
      const summary = await prisma.message.findUnique({ where: { id: unsubscribedMessageId }, select: MESSAGE_SUMMARY })
      await recordWebhookEvent(contact.organizationId, 'message.unsubscribe', { message: summary, list: { id: list.id, name: list.name, slug: list.slug }, scope }, { queue: await getQueue() })
    } catch (err) {
      console.error('Webhook emit failed', err)
    }
  }
  return { ok: true, listName: list.name }
}
