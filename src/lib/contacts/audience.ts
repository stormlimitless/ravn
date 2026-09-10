import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { compileFilter } from '@/lib/segments/compile'
import type { Filter } from '@/lib/segments/schemas'
import type { Db } from './memberships'

export type AudienceFilter = { organizationId: string; listId: string; tagFilter: string | null; segmentFilter: Filter | null }
export type AudienceContact = { id: string; email: string; firstName: string | null; lastName: string | null; attributes: Record<string, unknown>; tags: string[] }

// Suppression has no relation to Contact (it joins on email), so this stays raw SQL.
function fromWhere(filter: AudienceFilter): Prisma.Sql {
  return Prisma.sql`
    FROM "Contact" c
    JOIN "ListMembership" m ON m."contactId" = c.id AND m."listId" = ${filter.listId} AND m."organizationId" = ${filter.organizationId} AND m.status = 'subscribed'
    WHERE c."organizationId" = ${filter.organizationId}
      AND c.status = 'active'
      AND (${filter.tagFilter}::text IS NULL OR c.tags @> ARRAY[${filter.tagFilter}]::text[])
      AND ${filter.segmentFilter === null ? Prisma.sql`TRUE` : compileFilter(filter.segmentFilter)}
      AND NOT EXISTS (SELECT 1 FROM "Suppression" s WHERE s."organizationId" = c."organizationId" AND s.email = c.email)`
}

export async function countAudience(filter: AudienceFilter, db: Db = prisma): Promise<number> {
  const rows = await db.$queryRaw<Array<{ count: number }>>(Prisma.sql`SELECT COUNT(*)::int AS count ${fromWhere(filter)}`)
  return rows[0]?.count ?? 0
}

export async function audiencePage(filter: AudienceFilter, opts: { after: string | null; limit: number }, db: Db = prisma): Promise<AudienceContact[]> {
  return db.$queryRaw<AudienceContact[]>(Prisma.sql`
    SELECT c.id, c.email, c."firstName", c."lastName", c.attributes, c.tags
    ${fromWhere(filter)}
      AND (${opts.after}::text IS NULL OR c.id > ${opts.after})
    ORDER BY c.id
    LIMIT ${opts.limit}`)
}
