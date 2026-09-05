import { withApiKey } from '@/lib/api/auth'
import { json, parseBody } from '@/lib/api/respond'
import { parseDateParam, parseLimit } from '@/lib/api/pagination'
import { eventView } from '@/lib/api/views'
import { EventInputSchema, listEvents, recordEvent } from '@/lib/events/events'
import { getQueue } from '@/lib/queue/queue'

export const POST = withApiKey('write', async (req, ctx) => {
  const input = await parseBody(req, EventInputSchema)
  const { event, created } = await recordEvent(ctx.organizationId, input, { queue: await getQueue() })
  return json(eventView(event), created ? 201 : 200)
})

export const GET = withApiKey('read', async (req, ctx) => {
  const params = new URL(req.url).searchParams
  const page = await listEvents(ctx.organizationId, {
    limit: parseLimit(params),
    cursor: params.get('cursor') ?? undefined,
    email: params.get('email') ?? undefined,
    name: params.get('name') ?? undefined,
    since: parseDateParam(params, 'since'),
    until: parseDateParam(params, 'until'),
  })
  return json({ data: page.items.map(eventView), nextCursor: page.nextCursor })
})
