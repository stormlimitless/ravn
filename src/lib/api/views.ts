import { z } from 'zod'
import { SLUG_PATTERN, type TemplateWithVersion } from '@/lib/email/templates'

export const MESSAGE_SUMMARY = {
  id: true, to: true, cc: true, bcc: true, from: true, fromName: true, replyTo: true, subject: true, state: true,
  tags: true, metadata: true, templateVersionId: true, sesMessageId: true, error: true,
  queuedAt: true, sentAt: true, deliveredAt: true, failedAt: true, createdAt: true,
} as const

export const TemplateBodySchema = z.object({
  name: z.string().min(1).max(100),
  subject: z.string().min(1).max(998),
  html: z.string().min(1).max(2_000_000),
  text: z.string().max(2_000_000).nullable().optional(),
  sampleData: z.record(z.string(), z.unknown()).nullable().optional(),
})

export const TemplateCreateSchema = TemplateBodySchema.extend({
  slug: z.string().regex(SLUG_PATTERN, 'Slug must be lowercase letters, digits and hyphens').max(100),
})

export function templateView(t: TemplateWithVersion) {
  const v = t.currentVersion
  return { id: t.id, slug: t.slug, name: t.name, version: v.version, subject: v.subject, html: v.html, text: v.text, sampleData: v.sampleData, createdAt: t.createdAt, updatedAt: t.updatedAt }
}
