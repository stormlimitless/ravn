import type { ContactStatus } from '@prisma/client'
import { withApiKey } from '@/lib/api/auth'
import { apiError, json, parseBody } from '@/lib/api/respond'
import { parseLimit } from '@/lib/api/pagination'
import { contactView } from '@/lib/api/views'
import { ContactError, ContactInputSchema, getContact, listContacts, upsertContact } from '@/lib/contacts/contacts'

const STATUSES: ContactStatus[] = ['active', 'unsubscribed', 'bounced', 'complained', 'inactive']

export const POST = withApiKey('write', async (req, ctx) => {
  const input = await parseBody(req, ContactInputSchema)
  try {
    const { contact, created } = await upsertContact(ctx.organizationId, input)
    const detail = await getContact(ctx.organizationId, contact.id)
    return json(contactView(detail ?? contact), created ? 201 : 200)
  } catch (err) {
    if (err instanceof ContactError && err.code === 'list_not_found') return apiError(422, 'list_not_found', err.message)
    throw err
  }
})

export const GET = withApiKey('read', async (req, ctx) => {
  const params = new URL(req.url).searchParams
  const status = params.get('status')
  const page = await listContacts(ctx.organizationId, {
    limit: parseLimit(params),
    cursor: params.get('cursor') ?? undefined,
    email: params.get('email') ?? undefined,
    tag: params.get('tag') ?? undefined,
    list: params.get('list') ?? undefined,
    status: status && STATUSES.includes(status as ContactStatus) ? (status as ContactStatus) : undefined,
  })
  return json({ data: page.items.map((c) => contactView(c)), nextCursor: page.nextCursor })
})
