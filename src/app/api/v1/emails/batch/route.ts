import { z } from 'zod'
import { withApiKey } from '@/lib/api/auth'
import { json, parseBody } from '@/lib/api/respond'
import { createMessage, SendError, SendInputSchema } from '@/lib/email/send'
import { recordEventForMessage } from '@/lib/events/events'
import { getQueue } from '@/lib/queue/queue'

const BatchSchema = z.object({ messages: z.array(z.unknown()).min(1).max(100) })

export const POST = withApiKey('send', async (req, ctx) => {
  const { messages } = await parseBody(req, BatchSchema)
  const queue = await getQueue()
  const results = []
  for (const raw of messages) {
    const parsed = SendInputSchema.safeParse(raw)
    if (!parsed.success) {
      results.push({ error: { code: 'validation_error', message: 'Message is invalid.', details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } })
      continue
    }
    try {
      const result = await createMessage(ctx.organizationId, parsed.data, { queue })
      await recordEventForMessage(ctx.organizationId, result, parsed.data.to, parsed.data.event, { queue })
      results.push({ id: result.id, state: result.state })
    } catch (err) {
      if (err instanceof SendError) results.push({ error: { code: err.code, message: err.message, ...(err.details === undefined ? {} : { details: err.details }) } })
      else throw err
    }
  }
  return json({ results })
})
