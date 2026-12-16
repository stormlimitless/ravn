import type { MessageState, Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { withApiKey } from '@/lib/api/auth'
import { json, parseBody } from '@/lib/api/respond'
import { cursorPage, parseDateParam, parseLimit } from '@/lib/api/pagination'
import { MESSAGE_SUMMARY } from '@/lib/api/views'
import { createMessage, SendInputSchema } from '@/lib/email/send'
import { recordEventForMessage } from '@/lib/events/events'
import { getQueue } from '@/lib/queue/queue'

const STATES: MessageState[] = ['queued', 'sending', 'sent', 'delivered', 'bounced', 'complained', 'failed']

export const POST = withApiKey('send', async (req, ctx) => {
  const input = await parseBody(req, SendInputSchema)
  const queue = await getQueue()
  const result = await createMessage(ctx.organizationId, input, { queue })
  await recordEventForMessage(ctx.organizationId, result, input.to, input.event, { queue })
  return json({ id: result.id, state: result.state }, result.replayed ? 200 : 202)
})

export const GET = withApiKey('read', async (req, ctx) => {
  const params = new URL(req.url).searchParams
  const limit = parseLimit(params)
  const state = params.get('state')
  const since = parseDateParam(params, 'since')
  const until = parseDateParam(params, 'until')
  const where: Prisma.MessageWhereInput = {
    organizationId: ctx.organizationId,
    ...(state && STATES.includes(state as MessageState) ? { state: state as MessageState } : {}),
    ...(params.get('to') ? { to: { has: params.get('to')!.toLowerCase() } } : {}),
    ...(params.get('tag') ? { tags: { has: params.get('tag')! } } : {}),
    ...(params.get('from') ? { from: params.get('from')! } : {}),
    ...(since || until ? { createdAt: { ...(since ? { gte: since } : {}), ...(until ? { lte: until } : {}) } } : {}),
    ...(params.get('campaign') ? { campaignId: params.get('campaign')! } : {}),
  }
  const cursor = params.get('cursor')
  if (cursor) {
    const cursorMessage = await prisma.message.findFirst({ where: { id: cursor, organizationId: ctx.organizationId }, select: { id: true } })
    if (!cursorMessage) return json({ data: [], nextCursor: null })
  }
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
