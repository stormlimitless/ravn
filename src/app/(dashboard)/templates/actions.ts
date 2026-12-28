'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { emptyDesign, parseCampaignDesign, renderDesign } from '@/lib/campaigns/design'
import { prisma } from '@/lib/db/prisma'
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
  // Saving details alongside untouched html keeps the builder document that html came from.
  const current = await getTemplate(org.id, slug)
  const design = current && current.currentVersion.html === parsed.data.html ? parseCampaignDesign(current.currentVersion.design) : null
  try {
    const updated = await updateTemplate(org.id, slug, { ...parsed.data, text: parsed.data.text || null, sampleData: sample.value, design })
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
    await createTemplate(org.id, { slug, name, subject: v.subject, html: v.html, text: v.text, sampleData: (v.sampleData as Record<string, unknown> | null) ?? null, design: parseCampaignDesign(v.design) })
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

export type TemplateDesignResult = { ok: true; version: number } | { ok: false; error: string }

/**
 * Saves the builder's document as the template's next version. The html is rendered here from the
 * validated document, never taken from the client, the same rule campaigns follow.
 */
export async function saveTemplateDesignAction(input: { slug: string; design: unknown; text?: string }): Promise<TemplateDesignResult> {
  const { org } = await requireOrg()
  const design = parseCampaignDesign(input.design)
  if (!design) return { ok: false, error: 'That design could not be read.' }
  const current = await getTemplate(org.id, input.slug)
  if (!current) return { ok: false, error: 'Template not found.' }
  const v = current.currentVersion
  const text = input.text?.trim() || null
  if (JSON.stringify(parseCampaignDesign(v.design)) === JSON.stringify(design) && (v.text ?? null) === text) return { ok: true, version: v.version }
  try {
    const updated = await updateTemplate(org.id, input.slug, {
      name: current.name,
      subject: v.subject,
      html: renderDesign(design, { baseUrl: process.env.PUBLIC_URL ?? '' }),
      text,
      sampleData: (v.sampleData as Record<string, unknown> | null) ?? null,
      design,
    })
    if (!updated) return { ok: false, error: 'Template not found.' }
    revalidatePath(`/templates/${input.slug}`)
    revalidatePath('/templates')
    return { ok: true, version: updated.currentVersion.version }
  } catch (err) {
    if (err instanceof TemplateError) return { ok: false, error: 'The template was saved somewhere else at the same time. Try again.' }
    throw err
  }
}

export async function saveTemplateDesignAndExitAction(formData: FormData): Promise<void> {
  const slug = String(formData.get('id') ?? '')
  let design: unknown = null
  try {
    design = JSON.parse(String(formData.get('design') ?? ''))
  } catch {}
  const result = await saveTemplateDesignAction({ slug, design, text: String(formData.get('text') ?? '') })
  redirect(result.ok ? `/templates/${encodeURIComponent(slug)}` : `/templates/${encodeURIComponent(slug)}/design?error=${encodeURIComponent(result.error)}`)
}

/** Makes an old version current again by saving it as the newest one, so history only grows. */
export async function restoreTemplateVersionAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  const slug = String(formData.get('slug') ?? '')
  const version = Number(formData.get('version'))
  const [current, old] = await Promise.all([
    getTemplate(org.id, slug),
    prisma.templateVersion.findFirst({ where: { version, template: { organizationId: org.id, slug } } }),
  ])
  if (!current || !old) fail(`/templates/${encodeURIComponent(slug)}`, 'That version no longer exists.')
  try {
    await updateTemplate(org.id, slug, {
      name: current.name,
      subject: old.subject,
      html: old.html,
      text: old.text,
      sampleData: (old.sampleData as Record<string, unknown> | null) ?? null,
      design: parseCampaignDesign(old.design),
    })
  } catch (err) {
    if (err instanceof TemplateError) fail(`/templates/${encodeURIComponent(slug)}`, 'The template was saved somewhere else at the same time. Try again.')
    throw err
  }
  revalidatePath(`/templates/${slug}`)
  redirect(`/templates/${encodeURIComponent(slug)}?restored=${version}`)
}

/** A new, empty template that opens straight in the builder. */
export async function createDesignTemplateAction(): Promise<void> {
  const { org } = await requireOrg()
  const name = 'Untitled template'
  const design = emptyDesign()
  let slug = ''
  for (let attempt = 0; attempt < 5 && !slug; attempt++) {
    const candidate = await uniqueTemplateSlug(org.id, name)
    try {
      await createTemplate(org.id, { slug: candidate, name, subject: 'A subject for your email', html: renderDesign(design, { baseUrl: process.env.PUBLIC_URL ?? '' }), design })
      slug = candidate
    } catch (err) {
      if (!(err instanceof TemplateError)) throw err
    }
  }
  if (!slug) fail('/templates/new', 'The template could not be created. Try again.')
  revalidatePath('/templates')
  redirect(`/templates/${slug}/design`)
}
