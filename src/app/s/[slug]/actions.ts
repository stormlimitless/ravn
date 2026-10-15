'use server'

import { headers } from 'next/headers'
import { z } from 'zod'
import { getPublishedSurveyBySlug, recentResponsesFromIp, recordResponse } from '@/lib/surveys/surveys'
import { parseSurveyQuestions } from '@/lib/surveys/schemas'
import { upsertContact } from '@/lib/contacts/contacts'

export type SubmitState = { error?: string; ok?: boolean }

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
const RATE_LIMIT_MAX = 5

export async function submitSurveyAction(_prev: SubmitState, formData: FormData): Promise<SubmitState> {
  const slug = String(formData.get('slug') ?? '')
  const survey = await getPublishedSurveyBySlug(slug)
  if (!survey) return { error: 'This survey is no longer available.' }

  // Honeypot — same approach as the public Forms submit action.
  if (String(formData.get('website') ?? '').trim()) return { ok: true }

  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
  if (ip) {
    const recent = await recentResponsesFromIp(survey.id, ip, RATE_LIMIT_WINDOW_MS)
    if (recent >= RATE_LIMIT_MAX) return { error: 'Too many submissions. Please try again later.' }
  }

  const questions = parseSurveyQuestions(survey.questions)
  const answers: Record<string, string> = {}
  for (const q of questions) {
    const value = String(formData.get(q.id) ?? '').trim()
    if (q.required && !value) return { error: `"${q.label}" is required.` }
    if (value) answers[q.id] = value
  }

  let contactId: string | null = null
  if (survey.collectEmail) {
    const email = String(formData.get('email') ?? '').trim()
    const parsedEmail = z.email().safeParse(email)
    if (!parsedEmail.success) return { error: 'Enter a valid email address.' }
    const { contact } = await upsertContact(survey.organizationId, { email: parsedEmail.data, source: 'form' })
    contactId = contact.id
  }

  await recordResponse(survey.id, contactId, ip, answers)
  return { ok: true }
}
