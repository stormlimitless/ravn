import { z } from 'zod'
import type { Campaign } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { cursorPage } from '@/lib/api/pagination'
import { renderTemplate, TemplateRenderError } from '@/lib/email/render'
import { resolveFrom, SendError } from '@/lib/email/send'
import { normalizeEmail } from '@/lib/email/suppression'
import { countAudience } from '@/lib/contacts/audience'
import { getSegment } from '@/lib/segments/segments'
import { parseFilter } from '@/lib/segments/schemas'
import { campaignContext, ensureUnsubscribeLink } from './content'
import { CAMPAIGN_SEND_EXPIRY_SECONDS } from './expand'
import { SAMPLE_CONTACT } from './sample'

export const CampaignInputSchema = z
  .object({
    name: z.string().min(1).max(200),
    subject: z.string().min(1).max(998),
    from: z.email().max(320),
    fromName: z.string().max(100).nullable().optional(),
    replyTo: z.email().max(320).nullable().optional(),
    listId: z.string().min(1),
    segmentId: z.string().min(1).max(64).nullable().optional(),
    tagFilter: z.string().min(1).max(64).nullable().optional(),
    templateId: z.string().min(1).nullable().optional(),
    html: z.string().min(1).max(2_000_000).nullable().optional(),
    text: z.string().max(2_000_000).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if (!!v.templateId === !!v.html) ctx.addIssue({ code: 'custom', message: 'Provide either a template or HTML content', path: ['html'] })
  })

export type CampaignInput = z.infer<typeof CampaignInputSchema>
export type CampaignErrorCode = 'not_found' | 'invalid_state' | 'list_not_found' | 'segment_not_found' | 'template_not_found' | 'invalid_from' | 'render_error' | 'empty_audience' | 'invalid_schedule'
export type CampaignContent = { subject: string; html: string; text: string | null; templateVersionId: string | null }

export class CampaignError extends Error {
  constructor(public code: CampaignErrorCode, message: string) {
    super(message)
  }
}

async function assertReferences(organizationId: string, input: CampaignInput) {
  const list = await prisma.list.findFirst({ where: { id: input.listId, organizationId }, select: { id: true } })
  if (!list) throw new CampaignError('list_not_found', 'The selected list does not exist.')
  if (input.segmentId) {
    const segment = await getSegment(organizationId, input.segmentId)
    if (!segment) throw new CampaignError('segment_not_found', 'The selected segment does not exist.')
  }
  if (input.templateId) {
    const template = await prisma.template.findFirst({ where: { id: input.templateId, organizationId }, select: { id: true } })
    if (!template) throw new CampaignError('template_not_found', 'The selected template does not exist.')
  }
}

function toData(input: CampaignInput) {
  return {
    name: input.name,
    subject: input.subject,
    from: normalizeEmail(input.from),
    fromName: input.fromName ?? null,
    replyTo: input.replyTo ? normalizeEmail(input.replyTo) : null,
    listId: input.listId,
    segmentId: input.segmentId ?? null,
    tagFilter: input.tagFilter ?? null,
    templateId: input.templateId ?? null,
    html: input.templateId ? null : input.html ?? null,
    text: input.templateId ? null : input.text ?? null,
  }
}

export async function createCampaign(organizationId: string, createdById: string, input: CampaignInput): Promise<Campaign> {
  await assertReferences(organizationId, input)
  return prisma.campaign.create({ data: { organizationId, createdById, ...toData(input) } })
}

export async function updateCampaign(organizationId: string, id: string, input: CampaignInput): Promise<Campaign> {
  await assertReferences(organizationId, input)
  const result = await prisma.campaign.updateMany({ where: { id, organizationId, state: 'draft' }, data: toData(input) })
  if (result.count === 0) {
    const existing = await getCampaign(organizationId, id)
    if (!existing) throw new CampaignError('not_found', 'Campaign not found.')
    throw new CampaignError('invalid_state', 'Only drafts can be edited.')
  }
  return prisma.campaign.findFirstOrThrow({ where: { id, organizationId } })
}

export async function getCampaign(organizationId: string, id: string): Promise<Campaign | null> {
  return prisma.campaign.findFirst({ where: { id, organizationId } })
}

export async function listCampaigns(
  organizationId: string,
  opts: { cursor?: string; limit?: number; state?: Campaign['state']; archived?: boolean } = {},
) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  const where = { organizationId, ...(opts.state ? { state: opts.state } : {}), archivedAt: opts.archived ? { not: null } : null }
  if (opts.cursor) {
    const owned = await prisma.campaign.findFirst({ where: { id: opts.cursor, ...where }, select: { id: true } })
    if (!owned) return { items: [] as Campaign[], nextCursor: null }
  }
  const rows = await prisma.campaign.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}

export async function archiveCampaign(organizationId: string, id: string): Promise<Campaign> {
  const result = await prisma.campaign.updateMany({
    where: { id, organizationId, state: { in: ['draft', 'sent', 'cancelled'] }, archivedAt: null },
    data: { archivedAt: new Date() },
  })
  if (result.count === 0) {
    const existing = await getCampaign(organizationId, id)
    if (!existing) throw new CampaignError('not_found', 'Campaign not found.')
    throw new CampaignError('invalid_state', existing.archivedAt ? 'The campaign is already archived.' : 'Scheduled or sending campaigns cannot be archived.')
  }
  return prisma.campaign.findFirstOrThrow({ where: { id, organizationId } })
}

export async function unarchiveCampaign(organizationId: string, id: string): Promise<Campaign> {
  const result = await prisma.campaign.updateMany({ where: { id, organizationId, archivedAt: { not: null } }, data: { archivedAt: null } })
  if (result.count === 0) {
    if (!(await getCampaign(organizationId, id))) throw new CampaignError('not_found', 'Campaign not found.')
    throw new CampaignError('invalid_state', 'The campaign is not archived.')
  }
  return prisma.campaign.findFirstOrThrow({ where: { id, organizationId } })
}

export async function deleteCampaign(organizationId: string, id: string): Promise<void> {
  const result = await prisma.campaign.deleteMany({ where: { id, organizationId, state: { in: ['draft', 'cancelled'] } } })
  if (result.count === 0) {
    if (!(await getCampaign(organizationId, id))) throw new CampaignError('not_found', 'Campaign not found.')
    throw new CampaignError('invalid_state', 'Only draft or cancelled campaigns can be deleted.')
  }
}

export async function resolveCampaignContent(organizationId: string, campaign: Campaign): Promise<CampaignContent> {
  if (campaign.state !== 'draft' || !campaign.templateId) {
    if (campaign.html === null) throw new CampaignError('render_error', 'The campaign has no content.')
    return { subject: campaign.subject, html: campaign.html, text: campaign.text, templateVersionId: campaign.templateVersionId }
  }
  const template = await prisma.template.findFirst({ where: { id: campaign.templateId, organizationId }, include: { currentVersion: true } })
  if (!template?.currentVersion) throw new CampaignError('template_not_found', 'The selected template no longer exists.')
  return { subject: campaign.subject, html: template.currentVersion.html, text: template.currentVersion.text, templateVersionId: template.currentVersion.id }
}

export async function scheduleCampaign(organizationId: string, id: string, scheduledAt: Date, deps: { queue: Queue }): Promise<Campaign> {
  const campaign = await getCampaign(organizationId, id)
  if (!campaign) throw new CampaignError('not_found', 'Campaign not found.')
  if (campaign.state !== 'draft') throw new CampaignError('invalid_state', 'Only drafts can be scheduled.')
  if (scheduledAt.getTime() < Date.now() - 60_000) throw new CampaignError('invalid_schedule', 'The send time is in the past.')
  const list = await prisma.list.findFirst({ where: { id: campaign.listId, organizationId }, select: { id: true } })
  if (!list) throw new CampaignError('list_not_found', 'The selected list no longer exists.')
  try {
    await resolveFrom(organizationId, campaign.from)
  } catch (err) {
    if (err instanceof SendError) throw new CampaignError('invalid_from', err.message)
    throw err
  }
  const content = await resolveCampaignContent(organizationId, campaign)
  try {
    renderTemplate(ensureUnsubscribeLink(content), campaignContext(SAMPLE_CONTACT, campaign).data)
  } catch (err) {
    if (err instanceof TemplateRenderError) throw new CampaignError('render_error', err.message)
    throw err
  }
  const segment = campaign.segmentId ? await getSegment(organizationId, campaign.segmentId) : null
  const audience = await countAudience({
    organizationId,
    listId: campaign.listId,
    tagFilter: campaign.tagFilter,
    segmentFilter: segment ? parseFilter(segment.filter) : null,
  })
  if (audience === 0) throw new CampaignError('empty_audience', 'No eligible recipients in the selected audience.')

  const claimed = await prisma.campaign.updateMany({
    where: { id, organizationId, state: 'draft', updatedAt: campaign.updatedAt },
    data: { state: 'scheduled', scheduledAt, html: content.html, text: content.text, templateVersionId: content.templateVersionId },
  })
  if (claimed.count === 0) throw new CampaignError('invalid_state', 'Only drafts can be scheduled.')
  const singletonKey = `${id}:${scheduledAt.toISOString()}`
  try {
    await deps.queue.enqueue('campaign.send', { campaignId: id }, { startAfter: scheduledAt, singletonKey, expireInSeconds: CAMPAIGN_SEND_EXPIRY_SECONDS })
  } catch (err) {
    await prisma.campaign.updateMany({
      where: { id, organizationId, state: 'scheduled' },
      data: { state: 'draft', scheduledAt: null, html: campaign.html, text: campaign.text, templateVersionId: campaign.templateVersionId },
    })
    throw err
  }
  return prisma.campaign.findFirstOrThrow({ where: { id, organizationId } })
}

export async function cancelCampaign(organizationId: string, id: string): Promise<Campaign> {
  const campaign = await getCampaign(organizationId, id)
  if (!campaign) throw new CampaignError('not_found', 'Campaign not found.')
  const now = new Date()
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.campaign.updateMany({ where: { id, organizationId, state: { in: ['scheduled', 'sending'] } }, data: { state: 'cancelled', completedAt: now } })
    if (claimed.count === 0) throw new CampaignError('invalid_state', 'Only scheduled or sending campaigns can be cancelled.')
    await tx.message.updateMany({ where: { organizationId, campaignId: id, state: 'queued' }, data: { state: 'failed', failedAt: now, error: 'campaign_cancelled' } })
  })
  return prisma.campaign.findFirstOrThrow({ where: { id, organizationId } })
}
