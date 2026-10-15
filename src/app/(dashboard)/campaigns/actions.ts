'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { archiveCampaign, CampaignError, CampaignInputSchema, cancelCampaign, createCampaign, deleteCampaign, getCampaign, resolveCampaignContent, scheduleCampaign, unarchiveCampaign, updateCampaign } from '@/lib/campaigns/campaigns'
import { campaignContext, ensureUnsubscribeLink } from '@/lib/campaigns/content'
import { createFolder, deleteFolder, FolderError, moveCampaignsToFolder, renameFolder } from '@/lib/campaigns/folders'
import { SAMPLE_CONTACT } from '@/lib/campaigns/sample'
import { countAudience } from '@/lib/contacts/audience'
import { getListById } from '@/lib/contacts/lists'
import { getSegment } from '@/lib/segments/segments'
import { parseFilter } from '@/lib/segments/schemas'
import { createMessage, SendError } from '@/lib/email/send'
import { getQueue } from '@/lib/queue/queue'

export type FormState = { error?: string; ok?: boolean }

const Fields = z.object({
  id: z.string().optional(),
  name: z.string().min(1, 'Enter a name').max(200),
  subject: z.string().min(1, 'Enter a subject').max(998),
  from: z.email('Enter a valid from address'),
  fromName: z.string().max(100).optional(),
  replyTo: z.union([z.email('Enter a valid reply-to address'), z.literal('')]).optional(),
  listId: z.string().min(1, 'Choose a list'),
  segmentId: z.string().optional(),
  tagFilter: z.string().max(64).optional(),
  contentMode: z.enum(['html', 'template']),
  templateId: z.string().optional(),
  html: z.string().optional(),
  text: z.string().optional(),
  intent: z.enum(['save', 'send', 'schedule']),
  scheduledAtIso: z.string().optional(),
})

export async function saveCampaignAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org, user } = await requireOrg()
  const parsed = Fields.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const v = parsed.data
  const input = CampaignInputSchema.safeParse({
    name: v.name,
    subject: v.subject,
    from: v.from,
    fromName: v.fromName?.trim() || null,
    replyTo: v.replyTo || null,
    listId: v.listId,
    segmentId: v.segmentId || null,
    tagFilter: v.tagFilter?.trim() || null,
    templateId: v.contentMode === 'template' ? v.templateId || null : null,
    html: v.contentMode === 'html' ? v.html || null : null,
    text: v.contentMode === 'html' ? v.text || null : null,
  })
  if (!input.success) return { error: input.error.issues[0].message }

  let id = v.id ?? ''
  let error: string | undefined
  try {
    id = id ? (await updateCampaign(org.id, id, input.data)).id : (await createCampaign(org.id, user.id, input.data)).id
    if (v.intent !== 'save') {
      const at = v.intent === 'send' ? new Date() : new Date(v.scheduledAtIso ?? '')
      if (Number.isNaN(at.getTime())) throw new CampaignError('invalid_schedule', 'Choose a date and time to schedule.')
      await scheduleCampaign(org.id, id, at, { queue: await getQueue() })
    }
  } catch (err) {
    if (!(err instanceof CampaignError)) throw err
    error = err.message
  }
  revalidatePath('/campaigns')
  if (id) revalidatePath(`/campaigns/${id}`)
  if (error && !v.id && id) redirect(`/campaigns/${id}?error=${encodeURIComponent(error)}`)
  if (error) return { error }
  if (v.intent !== 'save' || !v.id) redirect(`/campaigns/${id}`)
  return { ok: true }
}

export async function sendCampaignTestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const to = z.email().safeParse(String(formData.get('to') ?? '').trim())
  if (!to.success) return { error: 'Enter a valid email address.' }
  const campaign = await getCampaign(org.id, String(formData.get('id')))
  if (!campaign) return { error: 'Campaign not found.' }
  try {
    const source = ensureUnsubscribeLink(await resolveCampaignContent(org.id, campaign))
    await createMessage(
      org.id,
      { to: [to.data], from: campaign.from, fromName: campaign.fromName ?? undefined, replyTo: campaign.replyTo ?? undefined, subject: source.subject, html: source.html, text: source.text ?? undefined, data: campaignContext(SAMPLE_CONTACT, campaign).data, tags: ['campaign-test', campaign.id] },
      { queue: await getQueue() },
    )
  } catch (err) {
    if (err instanceof SendError || err instanceof CampaignError) return { error: err.message }
    throw err
  }
  return { ok: true }
}

export async function audienceCountAction(listId: string, tagFilter: string, segmentId: string): Promise<number | null> {
  const { org } = await requireOrg()
  const list = await getListById(org.id, listId)
  if (!list) return null
  const segment = segmentId ? await getSegment(org.id, segmentId) : null
  return countAudience({ organizationId: org.id, listId: list.id, tagFilter: tagFilter.trim() || null, segmentFilter: segment ? parseFilter(segment.filter) : null })
}

export async function cancelCampaignAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  try {
    await cancelCampaign(org.id, id)
  } catch (err) {
    if (!(err instanceof CampaignError)) throw err
  }
  revalidatePath('/campaigns')
  revalidatePath(`/campaigns/${id}`)
}

export async function archiveCampaignAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  try {
    await archiveCampaign(org.id, id)
  } catch (err) {
    if (!(err instanceof CampaignError)) throw err
  }
  revalidatePath('/campaigns')
  revalidatePath(`/campaigns/${id}`)
}

export async function unarchiveCampaignAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  try {
    await unarchiveCampaign(org.id, id)
  } catch (err) {
    if (!(err instanceof CampaignError)) throw err
  }
  revalidatePath('/campaigns')
  revalidatePath(`/campaigns/${id}`)
}

const FolderName = z.string().trim().min(1, 'Enter a folder name').max(100, 'Use at most 100 characters')

export async function createFolderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const name = FolderName.safeParse(String(formData.get('name') ?? ''))
  if (!name.success) return { error: name.error.issues[0].message }
  try {
    await createFolder(org.id, name.data)
  } catch (err) {
    if (!(err instanceof FolderError)) throw err
    return { error: err.message }
  }
  revalidatePath('/campaigns')
  return { ok: true }
}

export async function renameFolderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const name = FolderName.safeParse(String(formData.get('name') ?? ''))
  if (!name.success) return { error: name.error.issues[0].message }
  try {
    await renameFolder(org.id, String(formData.get('id') ?? ''), name.data)
  } catch (err) {
    if (!(err instanceof FolderError)) throw err
    return { error: err.message }
  }
  revalidatePath('/campaigns')
  return { ok: true }
}

export async function deleteFolderAction(formData: FormData) {
  const { org } = await requireOrg()
  let error: string | undefined
  try {
    await deleteFolder(org.id, String(formData.get('id') ?? ''))
  } catch (err) {
    if (!(err instanceof FolderError)) throw err
    error = err.message
  }
  revalidatePath('/campaigns')
  // The deleted folder was very likely the active filter, so drop back to the unfiltered list
  // rather than leaving ?folder= pointing at something that no longer exists.
  redirect(error ? `/campaigns?error=${encodeURIComponent(error)}` : '/campaigns')
}

export async function moveCampaignsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const ids = formData.getAll('ids').map(String).filter(Boolean)
  if (ids.length === 0) return { error: 'Select at least one campaign.' }
  // The select submits '' for "unfiled"; moveCampaignsToFolder takes null for that.
  const folderId = String(formData.get('folderId') ?? '') || null
  let moved: number
  try {
    moved = await moveCampaignsToFolder(org.id, ids, folderId)
  } catch (err) {
    if (!(err instanceof FolderError)) throw err
    return { error: err.message }
  }
  revalidatePath('/campaigns')
  for (const id of ids) revalidatePath(`/campaigns/${id}`)
  if (moved === 0) return { error: 'Those campaigns could not be found.' }
  return { ok: true }
}

export async function deleteCampaignAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  try {
    await deleteCampaign(org.id, id)
  } catch (err) {
    if (!(err instanceof CampaignError)) throw err
    revalidatePath(`/campaigns/${id}`)
    redirect(`/campaigns/${id}?error=${encodeURIComponent(err.message)}`)
  }
  revalidatePath('/campaigns')
  redirect('/campaigns')
}
