import { prisma } from '@/lib/db/prisma'
import { withApiKey } from '@/lib/api/auth'
import { apiError, json } from '@/lib/api/respond'
import { parseLimit } from '@/lib/api/pagination'
import { listSegmentMembers } from '@/lib/segments/membership'
import { getSegment } from '@/lib/segments/segments'

// The stored set, not a live evaluation: an untracked segment has no members here even when contacts
// match its filter, which is the difference between this and /contacts.
export const GET = withApiKey('read', async (req, ctx, params) => {
  const segment = await getSegment(ctx.organizationId, params.id)
  if (!segment) return apiError(404, 'not_found', 'Segment not found.')
  const search = new URL(req.url).searchParams
  const limit = parseLimit(search)
  const cursor = search.get('cursor')
  if (cursor) {
    // Membership pages on contact id, so a cursor from another organization must not anchor this window.
    const owned = await prisma.contact.findFirst({ where: { id: cursor, organizationId: ctx.organizationId }, select: { id: true } })
    if (!owned) return json({ data: [], nextCursor: null })
  }
  const rows = await listSegmentMembers(ctx.organizationId, params.id, { after: cursor, limit: limit + 1 })
  const page = rows.slice(0, limit)
  return json({ data: page, nextCursor: rows.length > limit ? page[page.length - 1].id : null })
})
