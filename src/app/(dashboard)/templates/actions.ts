'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { createTemplate, deleteTemplate, getTemplate, SLUG_PATTERN, TemplateError, updateTemplate } from '@/lib/email/templates'
import { createMessage, SendError } from '@/lib/email/send'
import { getQueue } from '@/lib/queue/queue'

export type FormState = { error?: string; ok?: boolean }

const Base = z.object({ name: z.string().min(1).max(100), subject: z.string().min(1).max(998), html: z.string().min(1), text: z.string().optional(), sampleData: z.string().optional() })
const Create = Base.extend({ slug: z.string().regex(SLUG_PATTERN, 'Slug must be lowercase letters, digits and hyphens') })

type Sample = { ok: true; value: Record<string, unknown> | null } | { ok: false; error: string }

function parseSample(raw: string | undefined): Sample {
  if (!raw?.trim()) return { ok: true, value: null }
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return { ok: true, value: parsed }
    return { ok: false, error: 'Sample data must be a JSON object.' }
  } catch {
    return { ok: false, error: 'Sample data is not valid JSON.' }
  }
}

export async function createTemplateAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const parsed = Create.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const sample = parseSample(parsed.data.sampleData)
  if (!sample.ok) return { error: sample.error }
  try {
    await createTemplate(org.id, { ...parsed.data, text: parsed.data.text || null, sampleData: sample.value })
  } catch (err) {
    if (err instanceof TemplateError) return { error: err.code === 'slug_taken' ? 'A template with that slug already exists.' : 'Invalid slug.' }
    throw err
  }
  redirect(`/templates/${parsed.data.slug}`)
}

export async function updateTemplateAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const slug = String(formData.get('slug'))
  const parsed = Base.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const sample = parseSample(parsed.data.sampleData)
  if (!sample.ok) return { error: sample.error }
  try {
    const updated = await updateTemplate(org.id, slug, { ...parsed.data, text: parsed.data.text || null, sampleData: sample.value })
    if (!updated) return { error: 'Template not found.' }
  } catch (err) {
    if (err instanceof TemplateError) return { error: 'The template was updated concurrently; try again.' }
    throw err
  }
  revalidatePath(`/templates/${slug}`)
  revalidatePath('/templates')
  return { ok: true }
}

export async function deleteTemplateAction(formData: FormData) {
  const { org } = await requireOrg()
  await deleteTemplate(org.id, String(formData.get('slug')))
  revalidatePath('/templates')
  redirect('/templates')
}

export async function sendTestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const slug = String(formData.get('slug'))
  const to = z.email().safeParse(String(formData.get('to') ?? '').trim())
  if (!to.success) return { error: 'Enter a valid email address.' }
  const template = await getTemplate(org.id, slug)
  if (!template) return { error: 'Template not found.' }
  try {
    await createMessage(org.id, { to: [to.data], template: slug, data: (template.currentVersion.sampleData as Record<string, unknown> | null) ?? {}, tags: ['test'] }, { queue: await getQueue() })
  } catch (err) {
    if (err instanceof SendError) return { error: err.message }
    throw err
  }
  return { ok: true }
}
