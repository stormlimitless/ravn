import { z } from 'zod'
import type { Campaign, Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { cursorPage } from '@/lib/api/pagination'
import { renderTemplate, TemplateRenderError } from '@/lib/email/render'
import { resolveFrom, SendError } from '@/lib/email/send'
import { normalizeEmail } from '@/lib/email/suppression'
import { countAudience } from '@/lib/contacts/audience'
import { getSegment } from '@/lib/segments/segments'
import { parseFilter } from '@/lib/segments/schemas'
import { variantSubjects } from './ab-test'
import { campaignContext, ensureUnsubscribeLink } from './content'
import { ensurePostalAddress } from './footer'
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

/**
 * Mailchimp's "Create an email": a named draft that the setup checklist fills in afterwards.
 * `subject` and `from` are NOT NULL in the schema, so they start empty rather than invented —
 * which is exactly what the checklist and `needsSetup` already read as "not set yet". A list is
 * required by the foreign key, so one has to be chosen here.
 */
export async function createDraft(organizationId: string, createdById: string, input: { name: string; listId: string }): Promise<Campaign> {
  const list = await prisma.list.findFirst({ where: { id: input.listId, organizationId }, select: { id: true } })
  if (!list) throw new CampaignError('list_not_found', 'Choose a list to send to.')
  return prisma.campaign.create({ data: { organizationId, createdById, name: input.name, listId: list.id, subject: '', from: '' } })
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

export const CAMPAIGN_SORTS = ['edited', 'created', 'oldest', 'name_asc', 'name_desc'] as const
export type CampaignSort = (typeof CAMPAIGN_SORTS)[number]

export const CAMPAIGNS_PER_PAGE = 20

export type CampaignFilter = {
  search?: string
  state?: Campaign['state']
  archived?: boolean
  /** undefined = any folder, null = unfiled only, string = that folder. */
  folderId?: string | null
  sort?: CampaignSort
  page?: number
  perPage?: number
}

export type CampaignListPage = { items: Campaign[]; total: number; page: number; perPage: number; pages: number }

function whereFor(organizationId: string, opts: Omit<CampaignFilter, 'sort' | 'page' | 'perPage'>): Prisma.CampaignWhereInput {
  const search = opts.search?.trim()
  return {
    organizationId,
    ...(opts.state ? { state: opts.state } : {}),
    // undefined folderId means "any folder"; null means "unfiled only". Prisma would treat an
    // explicit `folderId: undefined` as no filter either way, but spelling it out keeps the two
    // cases from collapsing if this where clause is ever reused somewhere stricter.
    ...(opts.folderId !== undefined ? { folderId: opts.folderId } : {}),
    archivedAt: opts.archived ? { not: null } : null,
    ...(search ? { OR: [{ name: { contains: search, mode: 'insensitive' as const } }, { subject: { contains: search, mode: 'insensitive' as const } }] } : {}),
  }
}

const ORDER: Record<CampaignSort, Prisma.CampaignOrderByWithRelationInput[]> = {
  // id breaks ties so paging is stable when several rows share a timestamp or a name.
  edited: [{ updatedAt: 'desc' }, { id: 'desc' }],
  created: [{ createdAt: 'desc' }, { id: 'desc' }],
  oldest: [{ createdAt: 'asc' }, { id: 'asc' }],
  name_asc: [{ name: 'asc' }, { id: 'asc' }],
  name_desc: [{ name: 'desc' }, { id: 'desc' }],
}

/**
 * Offset paging for the dashboard list, which shows a total and numbered pages. The cursor-based
 * `listCampaigns` below is left alone: the public v1 API pages by cursor and must keep doing so.
 */
export async function listCampaignPage(organizationId: string, opts: CampaignFilter = {}): Promise<CampaignListPage> {
  const perPage = Math.min(Math.max(Math.trunc(opts.perPage ?? CAMPAIGNS_PER_PAGE), 1), 100)
  const where = whereFor(organizationId, opts)
  const total = await prisma.campaign.count({ where })
  const pages = Math.max(1, Math.ceil(total / perPage))
  // Clamp rather than 404: archiving the last row of page 3 should land on a real page.
  const page = Math.min(Math.max(1, Math.trunc(opts.page ?? 1)), pages)
  const items = await prisma.campaign.findMany({ where, orderBy: ORDER[opts.sort ?? 'edited'], skip: (page - 1) * perPage, take: perPage })
  return { items, total, page, perPage, pages }
}

/** The one date a campaign is filed under, most definitive first. */
export function campaignDate(c: Pick<Campaign, 'completedAt' | 'startedAt' | 'scheduledAt' | 'createdAt'>): Date {
  return c.completedAt ?? c.startedAt ?? c.scheduledAt ?? c.createdAt
}

/** A month of calendar cells cannot hold more than this many campaigns legibly anyway. */
export const CALENDAR_LIMIT = 500

export async function listCampaignsInRange(
  organizationId: string,
  range: { from: Date; to: Date },
  opts: Omit<CampaignFilter, 'sort' | 'page' | 'perPage'> = {},
): Promise<Campaign[]> {
  const within = { gte: range.from, lt: range.to }
  // `campaignDate` resolves the first non-null of four columns, which no index can serve, so the
  // query asks for rows where *any* of them falls in the range — a superset — and the resolved
  // date is checked here.
  const rows = await prisma.campaign.findMany({
    where: { AND: [whereFor(organizationId, opts), { OR: [{ completedAt: within }, { startedAt: within }, { scheduledAt: within }, { createdAt: within }] }] },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: CALENDAR_LIMIT,
  })
  return rows.filter((c) => {
    const at = campaignDate(c)
    return at >= range.from && at < range.to
  })
}

export async function listCampaigns(
  organizationId: string,
  opts: { cursor?: string; limit?: number; state?: Campaign['state']; archived?: boolean; folderId?: string | null } = {},
) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  const where = whereFor(organizationId, opts)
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
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { postalAddress: true } })
  try {
    const source = ensurePostalAddress(ensureUnsubscribeLink(content), org.postalAddress)
    for (const subject of variantSubjects(campaign)) renderTemplate({ ...source, subject }, campaignContext(SAMPLE_CONTACT, { ...campaign, subject }).data)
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
    const claimed = await tx.campaign.updateMany({ where: { id, organizationId, state: { in: ['scheduled', 'sending', 'paused'] } }, data: { state: 'cancelled', completedAt: now } })
    if (claimed.count === 0) throw new CampaignError('invalid_state', 'Only scheduled, sending or paused campaigns can be cancelled.')
    await tx.message.updateMany({ where: { organizationId, campaignId: id, state: 'queued' }, data: { state: 'failed', failedAt: now, error: 'campaign_cancelled' } })
  })
  return prisma.campaign.findFirstOrThrow({ where: { id, organizationId } })
}
