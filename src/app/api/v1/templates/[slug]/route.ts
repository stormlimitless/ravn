import { withApiKey } from '@/lib/api/auth'
import { apiError, json, parseBody } from '@/lib/api/respond'
import { deleteTemplate, getTemplate, TemplateError, updateTemplate } from '@/lib/email/templates'
import { TemplateBodySchema, templateView } from '@/lib/api/views'

export const GET = withApiKey('read', async (_req, ctx, params) => {
  const template = await getTemplate(ctx.organizationId, params.slug)
  return template ? json(templateView(template)) : apiError(404, 'not_found', 'Template not found.')
})

export const PUT = withApiKey('write', async (req, ctx, params) => {
  const input = await parseBody(req, TemplateBodySchema)
  try {
    const template = await updateTemplate(ctx.organizationId, params.slug, input)
    return template ? json(templateView(template)) : apiError(404, 'not_found', 'Template not found.')
  } catch (err) {
    if (err instanceof TemplateError && err.code === 'version_conflict') return apiError(409, 'version_conflict', 'The template was updated concurrently; retry.')
    throw err
  }
})

export const DELETE = withApiKey('write', async (_req, ctx, params) => {
  return (await deleteTemplate(ctx.organizationId, params.slug)) ? new Response(null, { status: 204 }) : apiError(404, 'not_found', 'Template not found.')
})
