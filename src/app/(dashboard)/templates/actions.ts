'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { createTemplate, deleteTemplate, getTemplate, SLUG_PATTERN, TemplateError, updateTemplate } from '@/lib/email/templates'
import { getCatalogTemplate, renderCatalogHtml } from '@/lib/email/catalog'
import { loadBrandTheme } from '@/lib/email/catalog/brand-kit'
import { uniqueTemplateSlug } from '@/lib/email/catalog/saved'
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

export async function deleteTemplatesAction(formData: FormData) {
  const { org } = await requireOrg()
  const slugs = formData.getAll('slugs').map(String).filter(Boolean)
  for (const slug of slugs) await deleteTemplate(org.id, slug)
  revalidatePath('/templates')
  // Staying on the list keeps the search and page the user was on.
  redirect(formData.get('back') ? String(formData.get('back')) : '/templates')
}

function fail(to: string, message: string): never {
  redirect(`${to}${to.includes('?') ? '&' : '?'}error=${encodeURIComponent(message)}`)
}

/**
 * Clones one of the built-in catalog templates into the org. The slug is derived from the name and
 * de-duplicated first, so picking the same stock template twice is an ordinary success rather than
 * a `slug_taken` error.
 */
export async function createFromCatalogAction(formData: FormData) {
  const { org } = await requireOrg()
  const back = String(formData.get('back') || '/templates/new')
  const entry = getCatalogTemplate(String(formData.get('catalogId') ?? ''))
  if (!entry) fail(back, 'That template is no longer available.')

  let overrides = null
  if (formData.get('brand') === '1') {
    const brand = await loadBrandTheme(org.id)
    if (brand.applied) overrides = brand.overrides
  }
  const html = renderCatalogHtml(entry.id, overrides) ?? entry.html
  const slug = await uniqueTemplateSlug(org.id, entry.name)
  try {
    await createTemplate(org.id, { slug, name: entry.name, subject: entry.subject, html, text: entry.text, sampleData: entry.sampleData })
  } catch (err) {
    if (err instanceof TemplateError) fail(back, 'The template could not be created. Try again.')
    throw err
  }
  revalidatePath('/templates')
  redirect(`/templates/${slug}`)
}

export async function duplicateTemplateAction(formData: FormData) {
  const { org } = await requireOrg()
  const back = String(formData.get('back') || '/templates')
  const source = await getTemplate(org.id, String(formData.get('slug') ?? ''))
  if (!source) fail(back, 'That template no longer exists.')
  const v = source.currentVersion
  const name = `${source.name} (copy)`.slice(0, 100)
  const slug = await uniqueTemplateSlug(org.id, name)
  try {
    await createTemplate(org.id, { slug, name, subject: v.subject, html: v.html, text: v.text, sampleData: (v.sampleData as Record<string, unknown> | null) ?? null })
  } catch (err) {
    if (err instanceof TemplateError) fail(back, 'The copy could not be created. Try again.')
    throw err
  }
  revalidatePath('/templates')
  redirect(`/templates/${slug}`)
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
