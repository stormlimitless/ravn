import { z } from 'zod'
import { withApiKey } from '@/lib/api/auth'
import { apiError, json, parseBody } from '@/lib/api/respond'
import { contactView } from '@/lib/api/views'
import { addEmailToList } from '@/lib/contacts/contacts'

const Schema = z.object({ email: z.email().max(320) })

export const POST = withApiKey('write', async (req, ctx, params) => {
  const { email } = await parseBody(req, Schema)
  const result = await addEmailToList(ctx.organizationId, params.slug, email)
  if (!result) return apiError(404, 'not_found', 'List not found.')
  if (result.outcome === 'previously_unsubscribed') return apiError(409, 'previously_unsubscribed', 'This contact unsubscribed from the list and cannot be re-added through the API.')
  return json(contactView(result.contact), result.outcome === 'subscribed' ? 201 : 200)
})
