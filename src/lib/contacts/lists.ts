import type { Contact, List, ListMembership } from '@prisma/client'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { SLUG_PATTERN } from '@/lib/email/templates'
import { cursorPage } from '@/lib/api/pagination'

export type ListInput = { name: string; slug?: string; description?: string | null }
export type ListWithCounts = List & { subscribed: number; unsubscribed: number; pending: number }

export class ListError extends Error {
  constructor(public code: 'slug_taken' | 'invalid_slug') {
    super(code)
  }
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export async function createList(organizationId: string, input: ListInput): Promise<List> {
  const slug = input.slug ?? slugify(input.name)
  if (!SLUG_PATTERN.test(slug)) throw new ListError('invalid_slug')
  try {
    return await prisma.list.create({ data: { organizationId, name: input.name, slug, description: input.description ?? null } })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ListError('slug_taken')
    throw err
  }
}

export async function getList(organizationId: string, slug: string): Promise<List | null> {
  return prisma.list.findUnique({ where: { organizationId_slug: { organizationId, slug } } })
}

export async function getListById(organizationId: string, id: string): Promise<List | null> {
  return prisma.list.findFirst({ where: { id, organizationId } })
}

export async function listLists(organizationId: string): Promise<ListWithCounts[]> {
  const [lists, counts] = await Promise.all([
    prisma.list.findMany({ where: { organizationId }, orderBy: { createdAt: 'asc' } }),
    prisma.listMembership.groupBy({ by: ['listId', 'status'], where: { organizationId }, _count: { _all: true } }),
  ])
  return lists.map((list) => ({
    ...list,
    subscribed: counts.find((c) => c.listId === list.id && c.status === 'subscribed')?._count._all ?? 0,
    unsubscribed: counts.find((c) => c.listId === list.id && c.status === 'unsubscribed')?._count._all ?? 0,
    pending: counts.find((c) => c.listId === list.id && c.status === 'pending')?._count._all ?? 0,
  }))
}

export async function listMembers(organizationId: string, listId: string, opts: { cursor?: string; limit?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.listMembership.findFirst({ where: { id: opts.cursor, organizationId, listId }, select: { id: true } })
    if (!owned) return { items: [] as Array<ListMembership & { contact: Contact }>, nextCursor: null }
  }
  const rows = await prisma.listMembership.findMany({
    where: { organizationId, listId },
    include: { contact: true },
    orderBy: [{ subscribedAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}
