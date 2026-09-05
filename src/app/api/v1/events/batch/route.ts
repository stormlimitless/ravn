import { z } from 'zod'
import { withApiKey } from '@/lib/api/auth'
import { json, parseBody } from '@/lib/api/respond'
import { eventView } from '@/lib/api/views'
import { EventInputSchema, recordEvent } from '@/lib/events/events'
import { getQueue } from '@/lib/queue/queue'

const BatchSchema = z.object({ events: z.array(z.unknown()).min(1).max(100) })

export const POST = withApiKey(async (req, ctx) => {
  const { events } = await parseBody(req, BatchSchema)
  const queue = await getQueue()
  const results: unknown[] = []
  for (const raw of events) {
    const parsed = EventInputSchema.safeParse(raw)
    if (!parsed.success) {
      results.push({ error: { code: 'validation_error', message: 'Event is invalid.', details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } })
      continue
    }
    const { event } = await recordEvent(ctx.organizationId, parsed.data, { queue })
    results.push(eventView(event))
  }
  return json({ results })
})
