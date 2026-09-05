import { prisma } from '@/lib/db/prisma'
import { withApiKey } from '@/lib/api/auth'
import { apiError, json } from '@/lib/api/respond'
import { MESSAGE_SUMMARY } from '@/lib/api/views'

export const GET = withApiKey('read', async (_req, ctx, params) => {
  const message = await prisma.message.findFirst({
    where: { id: params.id, organizationId: ctx.organizationId },
    select: { ...MESSAGE_SUMMARY, events: { select: { type: true, occurredAt: true, payload: true }, orderBy: { occurredAt: 'asc' } } },
  })
  if (!message) return apiError(404, 'not_found', 'Message not found.')
  return json(message)
})
