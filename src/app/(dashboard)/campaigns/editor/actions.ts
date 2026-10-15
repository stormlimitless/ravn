'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { readSetup, stripSetup, writeSetup } from '@/lib/campaigns/audience-targeting'
import { parseCampaignDesign, renderDesign, type CampaignDesign } from '@/lib/campaigns/design'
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

/** Replaces the whole design with a template's markup, kept as one editable Code block. */
export async function templateHtmlAction(templateId: string): Promise<{ html: string } | { error: string }> {
  const { org } = await requireOrg()
  const template = await prisma.template.findFirst({
    where: { id: templateId, organizationId: org.id },
    select: { currentVersion: { select: { html: true } } },
  })
  if (!template?.currentVersion) return { error: 'That template has no saved content.' }
  return { html: template.currentVersion.html }
}
