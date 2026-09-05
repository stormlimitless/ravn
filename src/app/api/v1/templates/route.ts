import { withApiKey } from '@/lib/api/auth'
import { apiError, json, parseBody } from '@/lib/api/respond'
import { TemplateCreateSchema, templateView } from '@/lib/api/views'
import { createTemplate, listTemplates, TemplateError } from '@/lib/email/templates'

export const GET = withApiKey('read', async (_req, ctx) => json({ data: await listTemplates(ctx.organizationId) }))

export const POST = withApiKey('write', async (req, ctx) => {
  const input = await parseBody(req, TemplateCreateSchema)
  try {
    return json(templateView(await createTemplate(ctx.organizationId, input)), 201)
  } catch (err) {
    if (err instanceof TemplateError && err.code === 'slug_taken') return apiError(409, 'slug_taken', `Template "${input.slug}" already exists.`)
    if (err instanceof TemplateError && err.code === 'invalid_slug') return apiError(400, 'validation_error', 'Slug must be lowercase letters, digits and hyphens.')
    throw err
  }
})
