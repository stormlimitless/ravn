import { withApiKey } from '@/lib/api/auth'
import { apiError, json, parseBody } from '@/lib/api/respond'
import { parseLimit } from '@/lib/api/pagination'
import { segmentView } from '@/lib/api/views'
import { memberCounts } from '@/lib/segments/membership'
import { createSegment, listSegments, SegmentError } from '@/lib/segments/segments'
import { SegmentInputSchema } from '@/lib/segments/schemas'

export const GET = withApiKey('read', async (req, ctx) => {
  const search = new URL(req.url).searchParams
  const page = await listSegments(ctx.organizationId, { cursor: search.get('cursor') ?? undefined, limit: parseLimit(search) })
  const counts = await memberCounts(ctx.organizationId, page.items.filter((s) => s.tracked).map((s) => s.id))
  return json({ data: page.items.map((s) => segmentView(s, counts.get(s.id) ?? 0)), nextCursor: page.nextCursor })
})

export const POST = withApiKey('write', async (req, ctx) => {
  const input = await parseBody(req, SegmentInputSchema)
  try {
    // An API key authenticates an organization, not a user, so the segment records no author.
    return json(segmentView(await createSegment(ctx.organizationId, null, input)), 201)
  } catch (err) {
    if (err instanceof SegmentError && err.code === 'slug_taken') return apiError(409, 'slug_taken', 'A segment with that slug already exists.')
    if (err instanceof SegmentError && err.code === 'invalid_slug') return apiError(400, 'validation_error', 'Slug must be lowercase letters, digits and hyphens.')
    throw err
  }
})
