import type { Prisma, SuppressionReason } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export async function findSuppressed(organizationId: string, emails: string[]): Promise<string[]> {
  const normalized = [...new Set(emails.map(normalizeEmail))]
  if (normalized.length === 0) return []
  const rows = await prisma.suppression.findMany({ where: { organizationId, email: { in: normalized } }, select: { email: true } })
  return rows.map((r) => r.email)
}

export async function addSuppression(
  organizationId: string,
  email: string,
  reason: SuppressionReason,
  sourceMessageId?: string,
  db: Prisma.TransactionClient | typeof prisma = prisma,
) {
  await db.suppression.upsert({
    where: { organizationId_email: { organizationId, email: normalizeEmail(email) } },
    update: {},
    create: { organizationId, email: normalizeEmail(email), reason, sourceMessageId: sourceMessageId ?? null },
  })
}

export async function removeSuppression(organizationId: string, email: string): Promise<boolean> {
  const result = await prisma.suppression.deleteMany({ where: { organizationId, email: normalizeEmail(email) } })
  return result.count > 0
}

export async function listSuppressions(organizationId: string, opts: { cursor?: string; limit?: number; search?: string }) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.suppression.findFirst({ where: { id: opts.cursor, organizationId }, select: { id: true } })
    if (!owned) return { items: [], nextCursor: null }
  }
  const items = await prisma.suppression.findMany({
    where: { organizationId, ...(opts.search ? { email: { contains: normalizeEmail(opts.search) } } : {}) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  const nextCursor = items.length > limit ? items[limit - 1].id : null
  return { items: items.slice(0, limit), nextCursor }
}
