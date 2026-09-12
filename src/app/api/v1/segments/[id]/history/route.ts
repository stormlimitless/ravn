import { withApiKey } from '@/lib/api/auth'
import { apiError, json } from '@/lib/api/respond'
import { parseLimit } from '@/lib/api/pagination'
import { segmentSnapshotView } from '@/lib/api/views'
import { segmentHistory } from '@/lib/segments/snapshots'
import { getSegment } from '@/lib/segments/segments'

// History starts when tracking starts. There is no backfill because there is nothing to backfill from.
export const GET = withApiKey('read', async (req, ctx, params) => {
  const segment = await getSegment(ctx.organizationId, params.id)
  if (!segment) return apiError(404, 'not_found', 'Segment not found.')
  const limit = parseLimit(new URL(req.url).searchParams)
  const rows = await segmentHistory(ctx.organizationId, params.id, { limit })
  return json({ data: rows.map(segmentSnapshotView) })
})
