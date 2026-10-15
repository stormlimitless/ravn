import { z } from 'zod'
import { Prisma, type Contact, type ContactStatus, type List, type ListMembership } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { normalizeEmail } from '@/lib/email/suppression'
import { cursorPage } from '@/lib/api/pagination'
import { getList } from './lists'
import { subscribeToList, unsubscribeFromList, type Db, type SubscribeOutcome } from './memberships'

export const ATTRIBUTE_KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/

export const AttributesSchema = z
  .record(z.string().regex(ATTRIBUTE_KEY, 'Attribute keys must start with a letter and contain only letters, digits and underscores'), z.union([z.string().max(1000), z.number(), z.boolean()]))
  .refine((o) => Object.keys(o).length <= 50, 'At most 50 attributes')

export const ContactInputSchema = z.object({
  email: z.email().max(320),
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
  attributes: AttributesSchema.optional(),
  tags: z.array(z.string().min(1).max(64)).max(50).optional(),
  lists: z.array(z.string().min(1).max(100)).max(20).optional(),
  source: z.enum(['import', 'api', 'manual', 'form']).optional(),
})

export type ContactInput = z.infer<typeof ContactInputSchema>
export type ContactDetail = Contact & { memberships: Array<ListMembership & { list: List }> }

export class ContactError extends Error {
  constructor(public code: 'list_not_found' | 'not_found', message: string) {
    super(message)
  }
}

export async function upsertContact(organizationId: string, input: ContactInput, db: Db = prisma): Promise<{ contact: Contact; created: boolean }> {
  const email = normalizeEmail(input.email)
  const listIds: string[] = []
  if (input.lists?.length) {
    const lists = await db.list.findMany({ where: { organizationId, slug: { in: input.lists } }, select: { id: true, slug: true } })
    const missing = input.lists.find((slug) => !lists.some((l) => l.slug === slug))
    if (missing) throw new ContactError('list_not_found', `List "${missing}" not found.`)
    listIds.push(...lists.map((l) => l.id))
  }

  const existing = await db.contact.findUnique({ where: { organizationId_email: { organizationId, email } } })
  let contact: Contact
  if (existing) {
    contact = await db.contact.update({
      where: { id: existing.id },
      data: {
        firstName: input.firstName ?? existing.firstName,
        lastName: input.lastName ?? existing.lastName,
        attributes: { ...(existing.attributes as Record<string, unknown>), ...(input.attributes ?? {}) } as Prisma.InputJsonValue,
        tags: [...new Set([...existing.tags, ...(input.tags ?? [])])],
      },
    })
  } else {
    try {
      contact = await db.contact.create({
        data: {
          organizationId,
          email,
          firstName: input.firstName ?? null,
          lastName: input.lastName ?? null,
          attributes: (input.attributes ?? {}) as Prisma.InputJsonValue,
          tags: input.tags ?? [],
          source: input.source ?? 'api',
        },
      })
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return upsertContact(organizationId, input, db)
      throw err
    }
  }
  for (const listId of listIds) await subscribeToList(organizationId, contact.id, listId, db)
  return { contact, created: !existing }
}

export type ContactFilter = { email?: string; tag?: string; list?: string; status?: ContactStatus; search?: string; cursor?: string; limit?: number }

export async function listContacts(organizationId: string, opts: ContactFilter = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.contact.findFirst({ where: { id: opts.cursor, organizationId }, select: { id: true } })
    if (!owned) return { items: [] as Contact[], nextCursor: null }
  }
  const where: Prisma.ContactWhereInput = {
    organizationId,
    ...(opts.search ? { email: { startsWith: normalizeEmail(opts.search) } } : {}),
    ...(opts.email ? { email: normalizeEmail(opts.email) } : {}),
    ...(opts.tag ? { tags: { has: opts.tag } } : {}),
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.list ? { memberships: { some: { status: 'subscribed', list: { slug: opts.list } } } } : {}),
  }
  const rows = await prisma.contact.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}

export async function getContact(organizationId: string, id: string): Promise<ContactDetail | null> {
  return prisma.contact.findFirst({ where: { id, organizationId }, include: { memberships: { include: { list: true }, orderBy: { subscribedAt: 'asc' } } } })
}

export async function deleteContact(organizationId: string, id: string): Promise<boolean> {
  const result = await prisma.contact.deleteMany({ where: { id, organizationId } })
  return result.count > 0
}

export async function updateContactTags(organizationId: string, id: string, tags: string[]): Promise<boolean> {
  const result = await prisma.contact.updateMany({ where: { id, organizationId }, data: { tags: [...new Set(tags)] } })
  return result.count > 0
}

export async function unsubscribeContact(organizationId: string, id: string, opts: { listSlug?: string } = {}): Promise<'ok' | 'not_found' | 'list_not_found'> {
  const contact = await prisma.contact.findFirst({ where: { id, organizationId }, select: { id: true } })
  if (!contact) return 'not_found'
  if (opts.listSlug) {
    const list = await getList(organizationId, opts.listSlug)
    if (!list) return 'list_not_found'
    await unsubscribeFromList(organizationId, id, list.id)
    return 'ok'
  }
  await prisma.$transaction([
    prisma.contact.update({ where: { id }, data: { status: 'unsubscribed' } }),
    prisma.listMembership.updateMany({ where: { organizationId, contactId: id, status: 'subscribed' }, data: { status: 'unsubscribed', unsubscribedAt: new Date() } }),
  ])
  return 'ok'
}

export async function addEmailToList(organizationId: string, listSlug: string, email: string): Promise<{ contact: Contact; outcome: SubscribeOutcome } | null> {
  const list = await getList(organizationId, listSlug)
  if (!list) return null
  const { contact } = await upsertContact(organizationId, { email, source: 'api' })
  const outcome = await subscribeToList(organizationId, contact.id, list.id)
  return { contact, outcome }
}
