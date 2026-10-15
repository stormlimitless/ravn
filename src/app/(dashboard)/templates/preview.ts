import { renderTemplate } from '@/lib/email/render'

/**
 * Thumbnails and previews show the template as a recipient would see it, so handlebars is resolved
 * against the sample data first. A template with a broken expression still has to render a tile,
 * hence the fall back to the raw source rather than a thrown render error.
 */
export function previewHtml(source: { subject: string; html: string; text?: string | null }, data: Record<string, unknown>): string {
  try {
    return renderTemplate(source, data).html
  } catch {
    return source.html
  }
}
