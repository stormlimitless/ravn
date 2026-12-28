'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { getPublishedFormBySlug, recentSubmissionsFromIp, recordSubmission } from '@/lib/forms/forms'
import { parseFormFields } from '@/lib/forms/schemas'
import { upsertContact } from '@/lib/contacts/contacts'
import { requestSubscription } from '@/lib/contacts/double-opt-in'
import { markEngaged } from '@/lib/contacts/list-cleanup'
import { getQueue } from '@/lib/queue/queue'

export type SubmitState = { error?: string; ok?: boolean }

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
const RATE_LIMIT_MAX = 5

export async function submitFormAction(_prev: SubmitState, formData: FormData): Promise<SubmitState> {
  const slug = String(formData.get('slug') ?? '')
  const form = await getPublishedFormBySlug(slug)
  if (!form) return { error: 'This form is no longer available.' }

  // Honeypot: a field real visitors never see or fill. A bot that fills it gets a fake success —
  // it has no signal that anything was rejected, which is the point.
  if (String(formData.get('website') ?? '').trim()) return { ok: true }

  const h = await headers()
  // Informational only, same caveat as session IP capture: a client can send any value here.
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
  if (ip) {
    const recent = await recentSubmissionsFromIp(form.id, ip, RATE_LIMIT_WINDOW_MS)
    if (recent >= RATE_LIMIT_MAX) return { error: 'Too many submissions. Please try again later.' }
  }

  const fields = parseFormFields(form.fields)
  const Schema = z.object({
    email: z.email(),
    firstName: fields.collectFirstName ? z.string().min(1).max(100) : z.string().max(100).optional(),
    lastName: fields.collectLastName ? z.string().min(1).max(100) : z.string().max(100).optional(),
  })
  const parsed = Schema.safeParse({
    email: String(formData.get('email') ?? '').trim(),
    firstName: String(formData.get('firstName') ?? '').trim() || undefined,
    lastName: String(formData.get('lastName') ?? '').trim() || undefined,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const { contact } = await upsertContact(form.organizationId, {
    email: parsed.data.email,
    firstName: parsed.data.firstName,
    lastName: parsed.data.lastName,
    tags: fields.tags,
    source: 'form',
  })
  // Signing up again is as clear a sign of interest as opening an email.
  await markEngaged(form.organizationId, contact.id)
  if (form.listId) await requestSubscription(form.organizationId, contact.id, form.listId, { queue: await getQueue() })
  await recordSubmission(form.id, contact.id, ip, { email: parsed.data.email, firstName: parsed.data.firstName, lastName: parsed.data.lastName })

  if (form.redirectUrl) redirect(form.redirectUrl)
  return { ok: true }
}
