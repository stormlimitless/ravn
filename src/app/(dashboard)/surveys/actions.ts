'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth/current-user'
import { createSurvey, deleteSurvey, SurveyError, updateSurvey } from '@/lib/surveys/surveys'
import { SurveyInputSchema } from '@/lib/surveys/schemas'

export type FormState = { error?: string; ok?: boolean }

export async function saveSurveyAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireAdmin()
  const id = String(formData.get('id') ?? '')
  const description = String(formData.get('description') ?? '').trim()
  const thankYouMessage = String(formData.get('thankYouMessage') ?? '').trim()

  let questions: unknown
  try {
    questions = JSON.parse(String(formData.get('questions') ?? '[]'))
  } catch {
    return { error: 'Questions are invalid.' }
  }

  const parsed = SurveyInputSchema.safeParse({
    slug: String(formData.get('slug') ?? '').trim(),
    name: String(formData.get('name') ?? '').trim(),
    status: String(formData.get('status') ?? 'draft'),
    heading: String(formData.get('heading') ?? '').trim(),
    description: description ? description : null,
    collectEmail: formData.get('collectEmail') === 'on',
    questions,
    thankYouMessage: thankYouMessage ? thankYouMessage : null,
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  let slug: string | undefined
  let error: string | undefined
  try {
    if (id) {
      await updateSurvey(org.id, id, parsed.data)
    } else {
      slug = (await createSurvey(org.id, parsed.data)).slug
    }
  } catch (err) {
    if (!(err instanceof SurveyError)) throw err
    error = err.message
  }
  revalidatePath('/surveys')
  if (id) revalidatePath(`/surveys/${parsed.data.slug}`)
  if (error) return { error }
  if (slug) redirect(`/surveys/${slug}`)
  return { ok: true }
}

export async function deleteSurveyAction(formData: FormData): Promise<void> {
  const { org } = await requireAdmin()
  const id = String(formData.get('id') ?? '')
  try {
    await deleteSurvey(org.id, id)
  } catch (err) {
    if (!(err instanceof SurveyError)) throw err
  }
  revalidatePath('/surveys')
  redirect('/surveys')
}
