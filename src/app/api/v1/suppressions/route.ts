import { z } from 'zod'
import { withApiKey } from '@/lib/api/auth'
import { json, parseBody } from '@/lib/api/respond'
import { parseLimit } from '@/lib/api/pagination'
import { addSuppression, listSuppressions } from '@/lib/email/suppression'

const AddSchema = z.object({ email: z.email(), reason: z.enum(['manual', 'hardBounce', 'complaint']).default('manual') })

export const GET = withApiKey('read', async (req, ctx) => {
  const params = new URL(req.url).searchParams
  const page = await listSuppressions(ctx.organizationId, { limit: parseLimit(params), cursor: params.get('cursor') ?? undefined, search: params.get('search') ?? undefined })
  return json({ data: page.items, nextCursor: page.nextCursor })
})

export const POST = withApiKey('write', async (req, ctx) => {
  const { email, reason } = await parseBody(req, AddSchema)
  await addSuppression(ctx.organizationId, email, reason)
  return json({ email: email.toLowerCase(), reason }, 201)
})
