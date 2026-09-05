import { z } from 'zod'
import { withApiKey } from '@/lib/api/auth'
import { apiError, json, parseBody } from '@/lib/api/respond'
import { listView } from '@/lib/api/views'
import { createList, ListError, listLists } from '@/lib/contacts/lists'

const CreateSchema = z.object({ name: z.string().min(1).max(100), slug: z.string().min(1).max(100).optional(), description: z.string().max(500).nullable().optional() })

export const GET = withApiKey('read', async (_req, ctx) => json({ data: (await listLists(ctx.organizationId)).map(listView) }))

export const POST = withApiKey('write', async (req, ctx) => {
  const input = await parseBody(req, CreateSchema)
  try {
    const list = await createList(ctx.organizationId, input)
    return json(listView({ ...list, subscribed: 0, unsubscribed: 0 }), 201)
  } catch (err) {
    if (err instanceof ListError && err.code === 'slug_taken') return apiError(409, 'slug_taken', 'A list with that slug already exists.')
    if (err instanceof ListError && err.code === 'invalid_slug') return apiError(400, 'validation_error', 'Slug must be lowercase letters, digits and hyphens.')
    throw err
  }
})
