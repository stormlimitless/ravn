import { prisma } from '@/lib/db/prisma'
import { withApiKey } from '@/lib/api/auth'
import { apiError } from '@/lib/api/respond'
import { getList } from '@/lib/contacts/lists'
import { unsubscribeFromList } from '@/lib/contacts/memberships'

export const DELETE = withApiKey('write', async (_req, ctx, params) => {
  const list = await getList(ctx.organizationId, params.slug)
  if (!list) return apiError(404, 'not_found', 'List not found.')
  const contact = await prisma.contact.findFirst({ where: { id: params.contactId, organizationId: ctx.organizationId }, select: { id: true } })
  if (!contact) return apiError(404, 'not_found', 'Contact not found.')
  await unsubscribeFromList(ctx.organizationId, contact.id, list.id)
  return new Response(null, { status: 204 })
})
