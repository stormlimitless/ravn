import { z } from 'zod'
import { Prisma, type Contact, type ContactStatus, type List, type ListMembership } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { normalizeEmail } from '@/lib/email/suppression'
import { cursorPage } from '@/lib/api/pagination'
import { getList } from './lists'
import { subscribeToList, unsubscribeFromList, type Db, type SubscribeOutcome } from './memberships'

export const ATTRIBUTE_KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/

/** The ceiling every write path honours, including the bulk tagger in ./tags. */
export const MAX_TAGS = 50

export const AttributesSchema = z
  .record(z.string().regex(ATTRIBUTE_KEY, 'Attribute keys must start with a letter and contain only letters, digits and underscores'), z.union([z.string().max(1000), z.number(), z.boolean()]))
  .refine((o) => Object.keys(o).length <= 50, 'At most 50 attributes')

export const ContactInputSchema = z.object({
  email: z.email().max(320),
  firstName: z.string().max(100).optional(),
  lastName: z.string().max(100).optional(),
  attributes: AttributesSchema.optional(),
  tags: z.array(z.string().min(1).max(64)).max(MAX_TAGS).optional(),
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

function whereFor(organizationId: string, opts: Omit<ContactFilter, 'cursor' | 'limit'>): Prisma.ContactWhereInput {
  return {
    organizationId,
    // Prefix rather than contains: the public API has always matched this way, and the column
    // is indexed on (organizationId, email), so a leading wildcard would give up that index.
    ...(opts.search ? { email: { startsWith: normalizeEmail(opts.search) } } : {}),
    ...(opts.email ? { email: normalizeEmail(opts.email) } : {}),
    ...(opts.tag ? { tags: { has: opts.tag } } : {}),
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.list ? { memberships: { some: { status: 'subscribed', list: { slug: opts.list } } } } : {}),
  }
}

export async function listContacts(organizationId: string, opts: ContactFilter = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.contact.findFirst({ where: { id: opts.cursor, organizationId }, select: { id: true } })
    if (!owned) return { items: [] as Contact[], nextCursor: null }
  }
  const rows = await prisma.contact.findMany({
    where: whereFor(organizationId, opts),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}

/** Header summary counts for the whole audience, regardless of the filters in the URL. */
export async function contactTotals(organizationId: string): Promise<{ total: number; subscribed: number }> {
  const [total, subscribed] = await Promise.all([
    prisma.contact.count({ where: { organizationId } }),
    prisma.contact.count({ where: { organizationId, status: 'active' } }),
  ])
  return { total, subscribed }
}

export const CONTACT_SORTS = ['added', 'oldest', 'email_asc', 'email_desc', 'changed'] as const
export type ContactSort = (typeof CONTACT_SORTS)[number]

export const CONTACTS_PER_PAGE = 25

const ORDER: Record<ContactSort, Prisma.ContactOrderByWithRelationInput[]> = {
  // id breaks ties so paging is stable when several rows share a timestamp.
  added: [{ createdAt: 'desc' }, { id: 'desc' }],
  oldest: [{ createdAt: 'asc' }, { id: 'asc' }],
  email_asc: [{ email: 'asc' }],
  email_desc: [{ email: 'desc' }],
  changed: [{ updatedAt: 'desc' }, { id: 'desc' }],
}

export type ContactPageFilter = Omit<ContactFilter, 'cursor' | 'limit'> & { sort?: ContactSort; page?: number; perPage?: number }

export type ContactListPage = { items: Contact[]; total: number; page: number; perPage: number; pages: number }

/**
 * Offset paging for the dashboard list, which shows a total and numbered pages. The cursor-based
 * `listContacts` above is left alone: the public v1 API pages by cursor and must keep doing so.
 */
export async function listContactPage(organizationId: string, opts: ContactPageFilter = {}): Promise<ContactListPage> {
  const perPage = Math.min(Math.max(Math.trunc(opts.perPage ?? CONTACTS_PER_PAGE), 1), 100)
  const where = whereFor(organizationId, opts)
  const total = await prisma.contact.count({ where })
  const pages = Math.max(1, Math.ceil(total / perPage))
  // Clamp rather than 404: deleting the last row of page 3 should land on a real page.
  const page = Math.min(Math.max(1, Math.trunc(opts.page ?? 1)), pages)
  const items = await prisma.contact.findMany({ where, orderBy: ORDER[opts.sort ?? 'added'], skip: (page - 1) * perPage, take: perPage })
  return { items, total, page, perPage, pages }
}

/**
 * The same two statements as `unsubscribeContact`, batched, so no membership is left subscribed
 * behind an unsubscribed contact. The count is contacts the organization owned, not memberships.
 */
export async function unsubscribeContacts(organizationId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0
  const [contacts] = await prisma.$transaction([
    prisma.contact.updateMany({ where: { organizationId, id: { in: ids } }, data: { status: 'unsubscribed' } }),
    prisma.listMembership.updateMany({ where: { organizationId, contactId: { in: ids }, status: { in: ['subscribed', 'pending'] } }, data: { status: 'unsubscribed', unsubscribedAt: new Date() } }),
  ])
  return contacts.count
}

export async function deleteContacts(organizationId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0
  const result = await prisma.contact.deleteMany({ where: { organizationId, id: { in: ids } } })
  return result.count
}

export async function getContact(organizationId: string, id: string): Promise<ContactDetail | null> {
  return prisma.contact.findFirst({ where: { id, organizationId }, include: { memberships: { include: { list: true }, orderBy: { subscribedAt: 'asc' } } } })
}

export async function deleteContact(organizationId: string, id: string): Promise<boolean> {
  const result = await prisma.contact.deleteMany({ where: { id, organizationId } })
  return result.count > 0
}

export const ProfileSchema = z.object({
  firstName: z.string().trim().max(100),
  lastName: z.string().trim().max(100),
  attributes: AttributesSchema,
})

/** Replaces the name and the whole attribute set, so an attribute left out is removed. */
export async function updateContactProfile(organizationId: string, id: string, profile: z.infer<typeof ProfileSchema>): Promise<boolean> {
  const { count } = await prisma.contact.updateMany({
    where: { id, organizationId },
    data: { firstName: profile.firstName || null, lastName: profile.lastName || null, attributes: profile.attributes as Prisma.InputJsonValue },
  })
  return count > 0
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
    prisma.listMembership.updateMany({ where: { organizationId, contactId: id, status: { in: ['subscribed', 'pending'] } }, data: { status: 'unsubscribed', unsubscribedAt: new Date() } }),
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
