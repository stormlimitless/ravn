import { withApiKey } from '@/lib/api/auth'
import { apiError, json } from '@/lib/api/respond'
import { contactView } from '@/lib/api/views'
import { deleteContact, getContact } from '@/lib/contacts/contacts'

export const GET = withApiKey(async (_req, ctx, params) => {
  const contact = await getContact(ctx.organizationId, params.id)
  return contact ? json(contactView(contact)) : apiError(404, 'not_found', 'Contact not found.')
})

export const DELETE = withApiKey(async (_req, ctx, params) => {
  return (await deleteContact(ctx.organizationId, params.id)) ? new Response(null, { status: 204 }) : apiError(404, 'not_found', 'Contact not found.')
})
