'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { parseCampaignDesign, renderDesign, type CampaignDesign } from '@/lib/campaigns/design'
import type { Campaign } from '@prisma/client'
import { requireOrg } from '@/lib/auth/current-user'
import { prisma } from '@/lib/db/prisma'
import { CampaignError, getCampaign, resolveCampaignContent, scheduleCampaign } from '@/lib/campaigns/campaigns'
import {
  countTargetedAudience,
  EXCLUSION_REASON_PREFIX,
  excludedAudiencePage,
  exclusionLabel,
  MERGE_TAGS,
  readSetup,
  resolveTargeting,
  stripSetup,
  writeSetup,
  type CampaignSetup,
  type TargetingFilter,
} from '@/lib/campaigns/audience-targeting'
import { AbTestInputSchema } from '@/lib/campaigns/ab-test'
import { getListById, slugify } from '@/lib/contacts/lists'
import { createTemplate, TemplateError } from '@/lib/email/templates'
import { getQueue } from '@/lib/queue/queue'
import { getSegment } from '@/lib/segments/segments'
import { hasContent, sendBlocker } from './sections'

const EXCLUSION_PAGE = 1000

function back(id: string, params: Record<string, string | undefined>): never {
  const search = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v ? [[k, v] as [string, string]] : [])))
  const query = search.toString()
  revalidatePath('/campaigns')
  revalidatePath(`/campaigns/${id}`)
  redirect(query ? `/campaigns/${id}?${query}` : `/campaigns/${id}`)
}

/** The same, for actions reachable only from the full-screen builder, which must stay open. */
function backToDesign(id: string, params: Record<string, string | undefined>): never {
  const search = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v ? [[k, v] as [string, string]] : [])))
  const query = search.toString()
  revalidatePath('/campaigns')
  revalidatePath(`/campaigns/${id}`)
  redirect(query ? `/campaigns/${id}/design?${query}` : `/campaigns/${id}/design`)
}

async function loadDraft(organizationId: string, id: string): Promise<Campaign> {
  const campaign = await getCampaign(organizationId, id)
  if (!campaign) back(id, { error: 'Campaign not found.' })
  if (campaign.state !== 'draft') back(id, { error: 'Only drafts can be edited.' })
  return campaign
}

// Every draft has content (the input schema insists on either html or a template), but a campaign
// still linked to a template keeps its html null. The setup marker needs an html string to live in,
// so a template-backed draft is materialised into its own html the first time it is edited here.
async function ownHtml(organizationId: string, campaign: Campaign): Promise<{ html: string; text: string | null }> {
  if (campaign.html !== null) return { html: campaign.html, text: campaign.text }
  try {
    const content = await resolveCampaignContent(organizationId, campaign)
    return { html: content.html, text: content.text }
  } catch (err) {
    // A template deleted under the draft leaves it with nothing; starting from blank content beats
    // refusing to edit the rest of the setup.
    if (!(err instanceof CampaignError)) throw err
    return { html: '', text: null }
  }
}

async function writeDraft(organizationId: string, id: string, data: Record<string, unknown>): Promise<void> {
  const result = await prisma.campaign.updateMany({ where: { id, organizationId, state: 'draft' }, data })
  if (result.count === 0) back(id, { error: 'Only drafts can be edited.' })
}

async function saveSetup(organizationId: string, campaign: Campaign, setup: CampaignSetup, extra: Record<string, unknown> = {}): Promise<void> {
  const content = await ownHtml(organizationId, campaign)
  await writeDraft(organizationId, campaign.id, { ...extra, html: writeSetup(content.html, setup), text: content.text, templateId: null, templateVersionId: null })
}

const TargetSchema = z.union([z.literal('all'), z.string().regex(/^(tag|segment):.+$/)])

function splitTarget(value: string): { tag: string | null; segmentId: string | null } {
  if (value === 'all' || value === '') return { tag: null, segmentId: null }
  const [kind, rest] = [value.slice(0, value.indexOf(':')), value.slice(value.indexOf(':') + 1)]
  return kind === 'tag' ? { tag: rest, segmentId: null } : { tag: null, segmentId: rest }
}

const ToFields = z.object({
  id: z.string().min(1),
  listId: z.string().min(1, 'Choose an audience'),
  sendTo: TargetSchema,
  exclude: z.union([z.literal(''), z.string().regex(/^(tag|segment):.+$/)]).default(''),
  personalizeTo: z.string().optional(),
  toMergeTag: z.enum(MERGE_TAGS).default(MERGE_TAGS[0]),
  engagedFirst: z.string().optional(),
})

export async function saveToSectionAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  const parsed = ToFields.safeParse(Object.fromEntries(formData))
  if (!parsed.success) back(String(formData.get('id') ?? ''), { section: 'to', error: parsed.error.issues[0].message })
  const v = parsed.data
  const campaign = await loadDraft(org.id, v.id)

  if (!(await getListById(org.id, v.listId))) back(v.id, { section: 'to', error: 'That audience no longer exists.' })
  const include = splitTarget(v.sendTo)
  const exclude = splitTarget(v.exclude)
  for (const segmentId of [include.segmentId, exclude.segmentId]) {
    if (segmentId && !(await getSegment(org.id, segmentId))) back(v.id, { section: 'to', error: 'That segment no longer exists.' })
  }
  if (include.tag && include.tag.length > 64) back(v.id, { section: 'to', error: 'That tag is too long.' })

  const setup: CampaignSetup = {
    ...readSetup(campaign.html),
    excludeKind: exclude.tag ? 'tag' : exclude.segmentId ? 'segment' : 'none',
    excludeValue: exclude.tag ?? exclude.segmentId ?? '',
    personalizeTo: v.personalizeTo === 'on' || v.personalizeTo === 'true',
    toMergeTag: v.toMergeTag,
  }
  await saveSetup(org.id, campaign, setup, { listId: v.listId, tagFilter: include.tag, segmentId: include.segmentId, engagedFirst: v.engagedFirst === 'on' })
  back(v.id, {})
}

const FromFields = z.object({
  id: z.string().min(1),
  from: z.email('Enter a valid from address'),
  fromName: z.string().max(100).optional(),
  replyTo: z.union([z.email('Enter a valid reply-to address'), z.literal('')]).optional(),
})

export async function saveFromSectionAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  const parsed = FromFields.safeParse(Object.fromEntries(formData))
  if (!parsed.success) back(String(formData.get('id') ?? ''), { section: 'from', error: parsed.error.issues[0].message })
  const v = parsed.data
  await loadDraft(org.id, v.id)
  await writeDraft(org.id, v.id, { from: v.from.trim().toLowerCase(), fromName: v.fromName?.trim() || null, replyTo: v.replyTo?.trim() || null })
  back(v.id, {})
}

const SubjectFields = z.object({
  id: z.string().min(1),
  subject: z.string().min(1, 'Enter a subject line').max(998),
  previewText: z.string().max(300).optional(),
})

export async function saveSubjectSectionAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  const parsed = SubjectFields.safeParse(Object.fromEntries(formData))
  if (!parsed.success) back(String(formData.get('id') ?? ''), { section: 'subject', error: parsed.error.issues[0].message })
  const v = parsed.data
  const campaign = await loadDraft(org.id, v.id)
  await saveSetup(org.id, campaign, { ...readSetup(campaign.html), previewText: v.previewText ?? '' }, { subject: v.subject.trim() })
  back(v.id, {})
}

const TestFields = z.object({
  id: z.string().min(1),
  enabled: z.string().optional(),
  subjectB: z.string().max(998).default(''),
  subjectC: z.string().max(998).default(''),
  testPercent: z.coerce.number(),
  testMetric: z.string(),
  testHours: z.coerce.number(),
})

export async function saveTestSectionAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  const parsed = TestFields.safeParse(Object.fromEntries(formData))
  if (!parsed.success) back(String(formData.get('id') ?? ''), { section: 'test', error: parsed.error.issues[0].message })
  const v = parsed.data
  await loadDraft(org.id, v.id)
  const testSubjects = [v.subjectB, v.subjectC].map((s) => s.trim()).filter(Boolean)
  if (!v.enabled || testSubjects.length === 0) {
    if (v.enabled) back(v.id, { section: 'test', error: 'Enter at least one other subject line to test.' })
    await writeDraft(org.id, v.id, { testSubjects: [], testPercent: null })
    back(v.id, {})
  }
  const test = AbTestInputSchema.safeParse({ testSubjects, testPercent: v.testPercent, testMetric: v.testMetric, testHours: v.testHours })
  if (!test.success) back(v.id, { section: 'test', error: 'Choose a test size, winning metric and duration from the lists.' })
  await writeDraft(org.id, v.id, test.data)
  back(v.id, {})
}

const ScheduleFields = z.object({ id: z.string().min(1), sendMode: z.enum(['now', 'later']), scheduledAtIso: z.string().optional() })

export async function saveScheduleSectionAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  const parsed = ScheduleFields.safeParse(Object.fromEntries(formData))
  if (!parsed.success) back(String(formData.get('id') ?? ''), { section: 'schedule', error: parsed.error.issues[0].message })
  const v = parsed.data
  await loadDraft(org.id, v.id)
  let scheduledAt: Date | null = null
  if (v.sendMode === 'later') {
    scheduledAt = new Date(v.scheduledAtIso ?? '')
    if (Number.isNaN(scheduledAt.getTime())) back(v.id, { section: 'schedule', error: 'Choose a date and time to schedule.' })
    if (scheduledAt.getTime() < Date.now() - 60_000) back(v.id, { section: 'schedule', error: 'The send time is in the past.' })
  }
  await writeDraft(org.id, v.id, { scheduledAt })
  back(v.id, {})
}



// Replaces, never adds to, whatever a previous attempt recorded: a changed "Do not send to" choice
// must not leave the old exclusion in force. Expansion skips any contact that already has a
// recipient row, so seeding these rows before the campaign leaves draft is what makes the exclusion
// bite on the real send path.
async function applyExclusions(organizationId: string, campaign: Campaign, filter: TargetingFilter, segmentName?: string): Promise<void> {
  await prisma.campaignRecipient.deleteMany({ where: { organizationId, campaignId: campaign.id, messageId: null, error: { startsWith: EXCLUSION_REASON_PREFIX } } })
  if (!filter.exclude) return
  const reason = `${EXCLUSION_REASON_PREFIX} ${exclusionLabel(filter.exclude, segmentName)}`.slice(0, 1000)
  let after: string | null = null
  for (;;) {
    const ids = await excludedAudiencePage(filter, { after, limit: EXCLUSION_PAGE })
    if (ids.length === 0) return
    await prisma.campaignRecipient.createMany({
      data: ids.map((contactId) => ({ organizationId, campaignId: campaign.id, contactId, error: reason })),
      skipDuplicates: true,
    })
    after = ids[ids.length - 1]
    if (ids.length < EXCLUSION_PAGE) return
  }
}

export async function sendCampaignAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  const id = String(formData.get('id') ?? '')
  const campaign = await loadDraft(org.id, id)
  const setup = readSetup(campaign.html)
  const filter = await resolveTargeting(org.id, campaign, setup, { getSegment })
  const recipients = await countTargetedAudience(filter)

  const blocker = sendBlocker({
    state: campaign.state,
    listId: campaign.listId,
    recipients,
    from: campaign.from,
    subject: campaign.subject,
    scheduledAt: campaign.scheduledAt,
    html: campaign.html,
    templateId: campaign.templateId,
  })
  if (blocker) back(id, { error: blocker })

  const excludedSegment = setup.excludeKind === 'segment' ? await getSegment(org.id, setup.excludeValue) : null
  await applyExclusions(org.id, campaign, filter, excludedSegment?.name)

  try {
    await scheduleCampaign(org.id, id, campaign.scheduledAt ?? new Date(), { queue: await getQueue() })
  } catch (err) {
    if (!(err instanceof CampaignError)) throw err
    back(id, { error: err.message })
  }
  back(id, {})
}

const TemplateFields = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, 'Enter a template name').max(200),
  // The design editor posts its live state so a template can be cut without saving the draft first.
  html: z.string().max(2_000_000).optional(),
  text: z.string().max(2_000_000).optional(),
  design: z.string().max(2_000_000).optional(),
})

function designField(raw: string | undefined): CampaignDesign | null {
  if (!raw) return null
  try {
    return parseCampaignDesign(JSON.parse(raw))
  } catch {
    return null
  }
}

export async function saveAsTemplateAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  const parsed = TemplateFields.safeParse(Object.fromEntries(formData))
  if (!parsed.success) backToDesign(String(formData.get('id') ?? ''), { error: parsed.error.issues[0].message })
  const v = parsed.data
  const campaign = await loadDraft(org.id, v.id)
  const stored = await ownHtml(org.id, campaign)
  // With the builder's document the template keeps its blocks, and its html is rendered here from them.
  const design = designField(v.design)
  const content = design
    ? { html: renderDesign(design, { baseUrl: process.env.PUBLIC_URL ?? '' }), text: v.text?.trim() || null }
    : v.html
      ? { html: v.html, text: v.text?.trim() || null }
      : stored
  const base = slugify(v.name)
  if (!base) backToDesign(v.id, { error: 'That template name has no letters or digits.' })

  // The setup marker is campaign-scoped bookkeeping, so it is stripped: a template carries content.
  const html = stripSetup(content.html)
  if (!hasContent(html)) backToDesign(v.id, { error: 'Design something before saving it as a template.' })
  const input = { name: v.name, subject: campaign.subject || v.name, html, text: content.text, design }
  // redirect() signals by throwing, so the outcome is decided first and acted on outside the catch.
  let error: string | undefined = 'A template with that name already exists.'
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      await createTemplate(org.id, { ...input, slug: attempt === 0 ? base : `${base}-${attempt + 1}` })
      error = undefined
      break
    } catch (err) {
      if (!(err instanceof TemplateError)) throw err
      if (err.code !== 'slug_taken') {
        error = 'That template name cannot be used.'
        break
      }
    }
  }
  backToDesign(v.id, error ? { error } : { saved: 'template' })
}
