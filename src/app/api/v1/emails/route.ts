import type { MessageState, Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { withApiKey } from '@/lib/api/auth'
import { json, parseBody } from '@/lib/api/respond'
import { cursorPage, parseLimit } from '@/lib/api/pagination'
import { MESSAGE_SUMMARY } from '@/lib/api/views'
import { createMessage, SendInputSchema } from '@/lib/email/send'
import { getQueue } from '@/lib/queue/queue'

const STATES: MessageState[] = ['queued', 'sending', 'sent', 'delivered', 'bounced', 'complained', 'failed']

export const POST = withApiKey(async (req, ctx) => {
  const input = await parseBody(req, SendInputSchema)
  const result = await createMessage(ctx.organizationId, input, { queue: await getQueue() })
  return json({ id: result.id, state: result.state }, result.replayed ? 200 : 202)
})

export const GET = withApiKey(async (req, ctx) => {
  const params = new URL(req.url).searchParams
  const limit = parseLimit(params)
  const state = params.get('state')
  const where: Prisma.MessageWhereInput = {
    organizationId: ctx.organizationId,
    ...(state && STATES.includes(state as MessageState) ? { state: state as MessageState } : {}),
    ...(params.get('to') ? { to: { has: params.get('to')!.toLowerCase() } } : {}),
    ...(params.get('tag') ? { tags: { has: params.get('tag')! } } : {}),
    ...(params.get('from') ? { from: params.get('from')! } : {}),
    ...(params.get('since') || params.get('until')
      ? { createdAt: { ...(params.get('since') ? { gte: new Date(params.get('since')!) } : {}), ...(params.get('until') ? { lte: new Date(params.get('until')!) } : {}) } }
      : {}),
  }
  const cursor = params.get('cursor')
  const rows = await prisma.message.findMany({
    where,
    select: MESSAGE_SUMMARY,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  })
  const page = cursorPage(rows, limit)
  return json({ data: page.items, nextCursor: page.nextCursor })
})
