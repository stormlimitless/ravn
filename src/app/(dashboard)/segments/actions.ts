'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireOrg } from '@/lib/auth/current-user'
import { countSegment, createSegment, deleteSegment, SegmentError, trackSegment, updateSegment } from '@/lib/segments/segments'
import { MAX_TRACKED_SEGMENTS } from '@/lib/segments/membership'
import { FilterSchema, SegmentInputSchema } from '@/lib/segments/schemas'

export type FormState = { error?: string }

const DELETE_REFUSALS: Partial<Record<SegmentError['code'], string>> = {
  segment_in_use: 'A draft, scheduled or sending campaign still uses this segment.',
  segment_is_trigger: 'An automation is triggered by this segment. Point it elsewhere or archive it first.',
}

export async function saveSegmentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org, user } = await requireOrg()
  const id = String(formData.get('id') ?? '')
  let filter: unknown
  try {
    filter = JSON.parse(String(formData.get('filter') ?? 'null'))
  } catch {
    return { error: 'The filter could not be read.' }
  }
  const parsed = SegmentInputSchema.safeParse({ name: String(formData.get('name') ?? ''), filter })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  let slug: string
  try {
    const segment = id ? await updateSegment(org.id, id, parsed.data) : await createSegment(org.id, user.id, parsed.data)
    slug = segment.slug
  } catch (err) {
    if (!(err instanceof SegmentError)) throw err
    if (err.code === 'slug_taken') return { error: 'A segment with that name already exists.' }
    if (err.code === 'invalid_slug') return { error: 'That name does not produce a usable slug.' }
    return { error: 'Segment not found.' }
  }
  revalidatePath('/segments')
  redirect(`/segments/${slug}`)
}

export async function deleteSegmentAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  const id = String(formData.get('id') ?? '')
  let error: string | undefined
  try {
    await deleteSegment(org.id, id)
  } catch (err) {
    if (!(err instanceof SegmentError)) throw err
    error = DELETE_REFUSALS[err.code] ?? 'Segment not found.'
  }
  revalidatePath('/segments')
  if (error) redirect(`/segments?error=${encodeURIComponent(error)}`)
  redirect('/segments')
}

export async function trackSegmentAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  const slug = String(formData.get('slug') ?? '')
  let error: string | undefined
  try {
    await trackSegment(org.id, String(formData.get('id') ?? ''), formData.get('tracked') === 'on')
  } catch (err) {
    if (!(err instanceof SegmentError)) throw err
    error = err.code === 'too_many_tracked' ? `You can track at most ${MAX_TRACKED_SEGMENTS} segments. Turn tracking off for another one first.` : 'Segment not found.'
  }
  revalidatePath('/segments')
  revalidatePath(`/segments/${slug}`)
  if (error) redirect(`/segments/${slug}?error=${encodeURIComponent(error)}`)
}

// Called from the builder on every edit, so it validates rather than trusting the client's tree.
export async function segmentCountAction(filterJson: string): Promise<number | null> {
  const { org } = await requireOrg()
  let raw: unknown
  try {
    raw = JSON.parse(filterJson)
  } catch {
    return null
  }
  const parsed = FilterSchema.safeParse(raw)
  if (!parsed.success) return null
  return countSegment(org.id, parsed.data)
}
