import { withApiKey } from '@/lib/api/auth'
import { apiError, json, parseBody } from '@/lib/api/respond'
import { segmentView } from '@/lib/api/views'
import { memberCounts } from '@/lib/segments/membership'
import { deleteSegment, getSegment, SegmentError, updateSegment } from '@/lib/segments/segments'
import { SegmentInputSchema } from '@/lib/segments/schemas'

export const GET = withApiKey('read', async (_req, ctx, params) => {
  const segment = await getSegment(ctx.organizationId, params.id)
  if (!segment) return apiError(404, 'not_found', 'Segment not found.')
  const counts = segment.tracked ? await memberCounts(ctx.organizationId, [segment.id]) : null
  return json(segmentView(segment, counts?.get(segment.id) ?? 0))
})

export const PUT = withApiKey('write', async (req, ctx, params) => {
  const input = await parseBody(req, SegmentInputSchema)
  try {
    return json(segmentView(await updateSegment(ctx.organizationId, params.id, input)))
  } catch (err) {
    if (err instanceof SegmentError && err.code === 'not_found') return apiError(404, 'not_found', 'Segment not found.')
    if (err instanceof SegmentError && err.code === 'slug_taken') return apiError(409, 'slug_taken', 'A segment with that slug already exists.')
    if (err instanceof SegmentError && err.code === 'invalid_slug') return apiError(400, 'validation_error', 'Slug must be lowercase letters, digits and hyphens.')
    throw err
  }
})

export const DELETE = withApiKey('write', async (_req, ctx, params) => {
  try {
    await deleteSegment(ctx.organizationId, params.id)
    return new Response(null, { status: 204 })
  } catch (err) {
    if (err instanceof SegmentError && err.code === 'not_found') return apiError(404, 'not_found', 'Segment not found.')
    if (err instanceof SegmentError && err.code === 'segment_in_use') return apiError(409, 'segment_in_use', 'A draft, scheduled or sending campaign still uses this segment.')
    if (err instanceof SegmentError && err.code === 'segment_is_trigger') return apiError(409, 'segment_is_trigger', 'An automation is triggered by this segment.')
    throw err
  }
})
