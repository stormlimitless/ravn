import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { fireListSubscribed } from '@/lib/automations/triggers'

export type Db = Prisma.TransactionClient | typeof prisma
export type SubscribeOutcome = 'subscribed' | 'already_subscribed' | 'previously_unsubscribed'

export async function subscribeToList(organizationId: string, contactId: string, listId: string, db: Db = prisma): Promise<SubscribeOutcome> {
  const existing = await db.listMembership.findUnique({ where: { contactId_listId: { contactId, listId } } })
  // The API, imports and automations are the operator's own sources, so an open confirmation stops mattering.
  if (existing?.status === 'pending') {
    const contact = await db.contact.findFirst({ where: { id: contactId, organizationId }, select: { status: true } })
    if (!contact || contact.status !== 'active') return 'previously_unsubscribed'
    const promoted = await db.listMembership.updateMany({ where: { id: existing.id, status: 'pending' }, data: { status: 'subscribed', subscribedAt: new Date() } })
    if (promoted.count > 0 && db === prisma) await fireListSubscribed(organizationId, contactId, listId)
    return 'subscribed'
  }
  if (existing) return existing.status === 'subscribed' ? 'already_subscribed' : 'previously_unsubscribed'
  // A globally unsubscribed, bounced or complained contact must not be pulled onto a new list by an API call or an import.
  const contact = await db.contact.findFirst({ where: { id: contactId, organizationId }, select: { status: true } })
  if (!contact || contact.status !== 'active') return 'previously_unsubscribed'
  try {
    await db.listMembership.create({ data: { organizationId, contactId, listId } })
    // Inside a caller's transaction the membership is not visible yet, so triggers fire only from the default client.
    if (db === prisma) await fireListSubscribed(organizationId, contactId, listId)
    return 'subscribed'
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return subscribeToList(organizationId, contactId, listId, db)
    throw err
  }
}

export async function unsubscribeFromList(organizationId: string, contactId: string, listId: string, db: Db = prisma): Promise<boolean> {
  const result = await db.listMembership.updateMany({
    where: { organizationId, contactId, listId, status: { in: ['subscribed', 'pending'] } },
    data: { status: 'unsubscribed', unsubscribedAt: new Date() },
  })
  return result.count > 0
}

// Dashboard-only: operators may re-subscribe someone who asked them to; the API never does.
export async function resubscribeToList(organizationId: string, contactId: string, listId: string, db: Db = prisma): Promise<void> {
  const [contact, list, existing] = await Promise.all([
    db.contact.findFirst({ where: { id: contactId, organizationId }, select: { id: true } }),
    db.list.findFirst({ where: { id: listId, organizationId }, select: { id: true } }),
    db.listMembership.findUnique({ where: { contactId_listId: { contactId, listId } }, select: { status: true } }),
  ])
  if (!contact || !list) return
  await db.listMembership.upsert({
    where: { contactId_listId: { contactId, listId } },
    update: { status: 'subscribed', subscribedAt: new Date(), unsubscribedAt: null },
    create: { organizationId, contactId, listId },
  })
  if (existing?.status !== 'subscribed' && db === prisma) await fireListSubscribed(organizationId, contactId, listId)
}
