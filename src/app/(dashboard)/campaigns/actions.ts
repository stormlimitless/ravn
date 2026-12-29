'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { archiveCampaign, CampaignError, cancelCampaign, createDraft, deleteCampaign, getCampaign, resolveCampaignContent, unarchiveCampaign } from '@/lib/campaigns/campaigns'
import { campaignContext, ensureUnsubscribeLink } from '@/lib/campaigns/content'
import { ensurePostalAddress } from '@/lib/campaigns/footer'
import { createFolder, deleteFolder, FolderError, moveCampaignsToFolder, renameFolder } from '@/lib/campaigns/folders'
import { sendToRest } from '@/lib/campaigns/engaged-first'
import { pauseCampaign, resumeCampaign } from '@/lib/campaigns/pause'
import { SAMPLE_CONTACT } from '@/lib/campaigns/sample'
import { countAudience } from '@/lib/contacts/audience'
import { getListById } from '@/lib/contacts/lists'
import { getSegment } from '@/lib/segments/segments'
import { parseFilter } from '@/lib/segments/schemas'
import { createMessage, SendError } from '@/lib/email/send'
import { getQueue } from '@/lib/queue/queue'
import { prisma } from '@/lib/db/prisma'

export type FormState = { error?: string; ok?: boolean; sent?: number }


const MAX_TEST_RECIPIENTS = 10

export async function sendCampaignTestAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const raw = [...new Set(String(formData.get('to') ?? '').split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))]
  if (raw.length === 0) return { error: 'Enter at least one email address.' }
  if (raw.length > MAX_TEST_RECIPIENTS) return { error: `Send a test to at most ${MAX_TEST_RECIPIENTS} addresses at a time.` }
  const invalid = raw.find((a) => !z.email().safeParse(a).success)
  if (invalid) return { error: `${invalid} is not a valid email address.` }
  const campaign = await getCampaign(org.id, String(formData.get('id')))
  if (!campaign) return { error: 'Campaign not found.' }
  try {
    const source = ensurePostalAddress(ensureUnsubscribeLink(await resolveCampaignContent(org.id, campaign)), org.postalAddress)
    const queue = await getQueue()
    // One message per address, so testers never see each other in the To line.
    for (const to of raw) {
      await createMessage(
        org.id,
        { to: [to], from: campaign.from, fromName: campaign.fromName ?? undefined, replyTo: campaign.replyTo ?? undefined, subject: source.subject, html: source.html, text: source.text ?? undefined, data: campaignContext(SAMPLE_CONTACT, campaign).data, tags: ['campaign-test', campaign.id] },
        { queue },
      )
    }
  } catch (err) {
    if (err instanceof SendError || err instanceof CampaignError) return { error: err.message }
    throw err
  }
  return { ok: true, sent: raw.length }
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

export async function pauseCampaignAction(formData: FormData) {
  const { org, user } = await requireOrg()
  const id = String(formData.get('id'))
  try {
    await pauseCampaign(org.id, id, `Paused by ${user.email}.`)
  } catch (err) {
    if (!(err instanceof CampaignError)) throw err
  }
  revalidatePath('/campaigns')
  revalidatePath(`/campaigns/${id}`)
}

export async function resumeCampaignAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  try {
    await resumeCampaign(org.id, id, { queue: await getQueue() })
  } catch (err) {
    if (!(err instanceof CampaignError)) throw err
  }
  revalidatePath('/campaigns')
  revalidatePath(`/campaigns/${id}`)
}

export async function sendToRestAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  try {
    await sendToRest(org.id, id, { queue: await getQueue() })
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

/** The create step: name it, then straight into the builder, the way Mailchimp opens the designer. */
export async function createDraftAction(formData: FormData): Promise<void> {
  const { org, user } = await requireOrg()
  const name = String(formData.get('name') ?? '').trim().slice(0, 200)
  const listId = String(formData.get('listId') ?? '')
  if (!name) redirect('/campaigns/new?error=Name+this+email+first.')
  let id: string
  try {
    id = (await createDraft(org.id, user.id, { name, listId })).id
  } catch (err) {
    if (!(err instanceof CampaignError)) throw err
    redirect(`/campaigns/new?error=${encodeURIComponent(err.message)}`)
  }
  revalidatePath('/campaigns')
  redirect(`/campaigns/${id}/start`)
}

export async function setArchiveVisibilityAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  await prisma.campaign.updateMany({ where: { id, organizationId: org.id }, data: { hideFromArchive: formData.get('hide') === '1' } })
  revalidatePath(`/campaigns/${id}`)
}
