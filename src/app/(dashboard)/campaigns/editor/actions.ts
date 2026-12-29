'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { readSetup, stripSetup, writeSetup } from '@/lib/campaigns/audience-targeting'
import { blankBlock, designFromHtml, emptyDesign, layoutBlock, parseCampaignDesign, prebuiltLayout, renderDesign, withBlocks, type CampaignDesign } from '@/lib/campaigns/design'
import { designFromEmailHtml } from '@/lib/campaigns/html-to-design'
import { getCatalogTemplate } from '@/lib/email/catalog'
import { BLANK_LAYOUTS, PREBUILT_LAYOUTS } from './palette'
import { prisma } from '@/lib/db/prisma'

export type DesignSaveResult = { ok: true; savedAt: number } | { ok: false; error: string }

const Payload = z.object({
  id: z.string().min(1).max(64),
  design: z.unknown(),
  text: z.string().max(2_000_000).optional(),
})

/**
 * The one place a design is written. `html` is re-rendered here, on the server, from the validated
 * document — never taken from the client — so whatever the send pipeline later reads out of
 * `campaign.html` is exactly what this document means. The setup marker (preview text, exclusions)
 * is campaign bookkeeping that lives inside the same string, so it is read first and written back.
 */
async function persist(id: string, design: CampaignDesign, text: string | undefined): Promise<DesignSaveResult> {
  const { org } = await requireOrg()
  const campaign = await prisma.campaign.findFirst({ where: { id, organizationId: org.id }, select: { html: true, state: true } })
  if (!campaign) return { ok: false, error: 'Campaign not found.' }
  if (campaign.state !== 'draft') return { ok: false, error: 'Only drafts can be edited.' }

  // Deliberately no <title> text: `hasContent` reads the stripped html to decide whether the
  // Content step is done, and a title would make an empty design look designed.
  const rendered = renderDesign(design, { baseUrl: process.env.PUBLIC_URL ?? '' })
  const html = writeSetup(stripSetup(rendered), readSetup(campaign.html))
  const result = await prisma.campaign.updateMany({
    where: { id, organizationId: org.id, state: 'draft' },
    data: { design, html, text: text?.trim() || null, templateId: null, templateVersionId: null },
  })
  if (result.count === 0) return { ok: false, error: 'Only drafts can be edited.' }
  return { ok: true, savedAt: Date.now() }
}

/** Debounced autosave from the editor. Returns a result rather than redirecting. */
export async function autosaveDesignAction(input: { id: string; design: unknown; text?: string }): Promise<DesignSaveResult> {
  const parsed = Payload.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'That design could not be saved.' }
  const design = parseCampaignDesign(parsed.data.design)
  if (!design) return { ok: false, error: 'That design could not be read.' }
  // No revalidatePath here: a debounced save every keystroke would re-run the whole campaign page
  // on the server. The checklist behind the editor is refreshed when the editor is closed.
  return persist(parsed.data.id, design, parsed.data.text)
}

/** "Save and exit": the same write, then back to the campaign's checklist. */
export async function saveAndExitDesignAction(formData: FormData): Promise<void> {
  const id = String(formData.get('id') ?? '')
  const parsed = Payload.safeParse({ id, design: safeJson(formData.get('design')), text: String(formData.get('text') ?? '') })
  // Back into the builder, not out of it: the document lives in the page and exiting discards it.
  if (!parsed.success) redirect(`/campaigns/${encodeURIComponent(id)}/design?error=That+design+could+not+be+saved.`)
  const design = parseCampaignDesign(parsed.data.design)
  if (!design) redirect(`/campaigns/${encodeURIComponent(id)}/design?error=That+design+could+not+be+read.`)
  const saved = await persist(parsed.data.id, design, parsed.data.text)
  revalidatePath('/campaigns')
  revalidatePath(`/campaigns/${parsed.data.id}`)
  redirect(saved.ok ? `/campaigns/${parsed.data.id}` : `/campaigns/${parsed.data.id}/design?error=${encodeURIComponent(saved.error)}`)
}

function safeJson(value: FormDataEntryValue | null): unknown {
  if (typeof value !== 'string') return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

/**
 * Mailchimp's "Start from a template" step: whichever source was picked becomes the campaign's
 * design, and the builder opens on it. Everything is resolved here, on the server, so the client
 * only ever posts which option was chosen.
 */
export async function startDesignAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  const id = String(formData.get('id') ?? '')
  const source = String(formData.get('source') ?? '')
  const key = String(formData.get('key') ?? '')
  const design = await designFor(org.id, source, key)
  if (!design) redirect(`/campaigns/${encodeURIComponent(id)}/start?error=That+option+is+no+longer+available.`)
  const saved = await persist(id, design, undefined)
  revalidatePath(`/campaigns/${id}`)
  redirect(saved.ok ? `/campaigns/${id}/design` : `/campaigns/${id}/start?error=${encodeURIComponent(saved.error)}`)
}

/**
 * Markup this app rendered reads back as real blocks; anything else is kept whole as a Code block
 * so it is still editable, just not visually.
 */
const readable = (html: string): CampaignDesign => designFromEmailHtml(html) ?? designFromHtml(html)

async function designFor(organizationId: string, source: string, key: string): Promise<CampaignDesign | null> {
  switch (source) {
    case 'scratch':
      return emptyDesign()
    case 'code':
      return withBlocks([blankBlock('code')])
    case 'layout': {
      const tile = BLANK_LAYOUTS.find((t) => t.id === key)
      if (tile) return withBlocks([layoutBlock(tile.count, tile.ratio)])
      const prebuilt = PREBUILT_LAYOUTS.find((t) => t.id === key)
      return prebuilt ? withBlocks([prebuiltLayout(prebuilt.id)]) : null
    }
    case 'catalog': {
      const template = getCatalogTemplate(key)
      return template ? readable(template.html) : null
    }
    case 'template':
      return templateDesign(organizationId, key)
    case 'campaign': {
      const previous = await prisma.campaign.findFirst({ where: { id: key, organizationId }, select: { design: true, html: true } })
      if (!previous) return null
      return parseCampaignDesign(previous.design) ?? readable(stripSetup(previous.html ?? ''))
    }
    default:
      return null
  }
}

/** A template built in the builder opens as the blocks it was made of; one written as html is read back. */
async function templateDesign(organizationId: string, templateId: string): Promise<CampaignDesign | null> {
  const template = await prisma.template.findFirst({
    where: { id: templateId, organizationId },
    select: { currentVersion: { select: { html: true, design: true } } },
  })
  const v = template?.currentVersion
  return v ? (parseCampaignDesign(v.design) ?? readable(v.html)) : null
}

/** Replaces the whole design with a template's. */
export async function templateDesignAction(templateId: string): Promise<{ design: CampaignDesign } | { error: string }> {
  const { org } = await requireOrg()
  const design = await templateDesign(org.id, templateId)
  return design ? { design } : { error: 'That template has no saved content.' }
}
