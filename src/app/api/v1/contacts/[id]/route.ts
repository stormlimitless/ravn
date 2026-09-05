import { withApiKey } from '@/lib/api/auth'
import { apiError, json } from '@/lib/api/respond'
import { contactView, eventView, runView } from '@/lib/api/views'
import { deleteContact, getContact } from '@/lib/contacts/contacts'
import { listContactEvents } from '@/lib/events/events'
import { listRuns } from '@/lib/automations/runs'

export const GET = withApiKey('read', async (_req, ctx, params) => {
  const contact = await getContact(ctx.organizationId, params.id)
  if (!contact) return apiError(404, 'not_found', 'Contact not found.')
  const [events, runs] = await Promise.all([listContactEvents(ctx.organizationId, contact.id, 20), listRuns(ctx.organizationId, { contactId: contact.id, limit: 20 })])
  return json({ ...contactView(contact), events: events.map(eventView), runs: runs.items.map(runView) })
})

export const DELETE = withApiKey('write', async (_req, ctx, params) => {
  return (await deleteContact(ctx.organizationId, params.id)) ? new Response(null, { status: 204 }) : apiError(404, 'not_found', 'Contact not found.')
})
