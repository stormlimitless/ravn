import { z } from 'zod'
import { withApiKey } from '@/lib/api/auth'
import { apiError, json, parseBody } from '@/lib/api/respond'
import { contactView } from '@/lib/api/views'
import { getContact, unsubscribeContact } from '@/lib/contacts/contacts'

const Schema = z.object({ list: z.string().min(1).max(100).optional() })

export const POST = withApiKey('write', async (req, ctx, params) => {
  const { list } = await parseBody(req, Schema)
  const result = await unsubscribeContact(ctx.organizationId, params.id, { listSlug: list })
  if (result === 'not_found') return apiError(404, 'not_found', 'Contact not found.')
  if (result === 'list_not_found') return apiError(422, 'list_not_found', `List "${list}" not found.`)
  const contact = await getContact(ctx.organizationId, params.id)
  return contact ? json(contactView(contact)) : apiError(404, 'not_found', 'Contact not found.')
})
