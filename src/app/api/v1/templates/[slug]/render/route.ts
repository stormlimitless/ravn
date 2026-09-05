import { z } from 'zod'
import { withApiKey } from '@/lib/api/auth'
import { apiError, json, parseBody } from '@/lib/api/respond'
import { getTemplate } from '@/lib/email/templates'
import { renderTemplate, TemplateRenderError } from '@/lib/email/render'

const RenderSchema = z.object({ data: z.record(z.string(), z.unknown()).default({}) })

export const POST = withApiKey('read', async (req, ctx, params) => {
  const { data } = await parseBody(req, RenderSchema)
  const template = await getTemplate(ctx.organizationId, params.slug)
  if (!template) return apiError(404, 'not_found', 'Template not found.')
  try {
    return json(renderTemplate(template.currentVersion, data))
  } catch (err) {
    if (err instanceof TemplateRenderError) return apiError(422, 'template_render_error', err.message, err.details)
    throw err
  }
})
