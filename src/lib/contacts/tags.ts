import { z } from 'zod'
import { prisma } from '@/lib/db/prisma'
import { MAX_TAGS } from './contacts'

export type TagWithCount = { name: string; count: number }

// The same shape ContactInputSchema allows, so a tag can never be renamed into something an import could not produce.
const TagNameSchema = z.string().min(1).max(64)

export class TagError extends Error {
  constructor(readonly code: 'invalid_name' | 'not_found', message: string) {
    super(message)
    this.name = 'TagError'
  }
}

function tagName(value: string): string {
  const parsed = TagNameSchema.safeParse(value.trim())
  if (!parsed.success) throw new TagError('invalid_name', 'Enter a tag of at most 64 characters.')
  return parsed.data
}

/**
 * Tags have no table of their own, so unnest + group by keeps the counting in Postgres instead of
 * pulling every contact. There is no index for it either: callers that only need the busiest few
 * (the contacts filter pill, the audience page) should pass a limit so the rows are cut in the
 * database rather than after transferring every distinct tag in the organization.
 */
export async function listTags(organizationId: string, limit?: number): Promise<TagWithCount[]> {
  return prisma.$queryRaw<TagWithCount[]>`
    SELECT t.name AS name, COUNT(*)::int AS count
    FROM "Contact" c, unnest(c.tags) AS t(name)
    WHERE c."organizationId" = ${organizationId}
    GROUP BY t.name
    ORDER BY 2 DESC, 1 ASC
    LIMIT ${limit ?? null}
  `
}

/**
 * Removing before appending keeps the array free of duplicates for contacts that already carry the
 * tag, the same trick `renameTag` uses. The cardinality check keeps this path inside the same
 * ceiling `ContactInputSchema` puts on the API and the CSV importer: a contact already at the limit
 * is skipped rather than failing the whole batch, so the returned count is rows actually tagged.
 */
export async function tagContacts(organizationId: string, ids: string[], name: string): Promise<number> {
  const tag = tagName(name)
  if (ids.length === 0) return 0
  return prisma.$executeRaw`
    UPDATE "Contact"
    SET tags = array_append(array_remove(tags, ${tag}), ${tag}), "updatedAt" = now() AT TIME ZONE 'UTC'
    WHERE "organizationId" = ${organizationId}
      AND id = ANY(${ids}::text[])
      AND (coalesce(array_length(tags, 1), 0) < ${MAX_TAGS} OR tags @> ARRAY[${tag}]::text[])
  `
}

export async function renameTag(organizationId: string, from: string, to: string): Promise<number> {
  const [oldName, newName] = [tagName(from), tagName(to)]
  // Dropping both names before appending the new one collapses the duplicate for contacts already carrying it.
  const count = await prisma.$executeRaw`
    UPDATE "Contact"
    SET tags = array_append(array_remove(array_remove(tags, ${oldName}), ${newName}), ${newName}), "updatedAt" = now() AT TIME ZONE 'UTC'
    WHERE "organizationId" = ${organizationId} AND tags @> ARRAY[${oldName}]::text[]
  `
  if (count === 0) throw new TagError('not_found', 'No contacts carry that tag.')
  return count
}

export async function deleteTag(organizationId: string, name: string): Promise<number> {
  const tag = tagName(name)
  const count = await prisma.$executeRaw`
    UPDATE "Contact"
    SET tags = array_remove(tags, ${tag}), "updatedAt" = now() AT TIME ZONE 'UTC'
    WHERE "organizationId" = ${organizationId} AND tags @> ARRAY[${tag}]::text[]
  `
  if (count === 0) throw new TagError('not_found', 'No contacts carry that tag.')
  return count
}
