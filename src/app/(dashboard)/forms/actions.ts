'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth/current-user'
import { createForm, deleteForm, FormError, updateForm } from '@/lib/forms/forms'
import { FormInputSchema } from '@/lib/forms/schemas'

export type FormState = { error?: string; ok?: boolean }

export async function saveFormAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireAdmin()
  const id = String(formData.get('id') ?? '')
  const description = String(formData.get('description') ?? '').trim()
  const redirectUrl = String(formData.get('redirectUrl') ?? '').trim()
  const listId = String(formData.get('listId') ?? '').trim()
  const tags = String(formData.get('tags') ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)

  const parsed = FormInputSchema.safeParse({
    slug: String(formData.get('slug') ?? '').trim(),
    name: String(formData.get('name') ?? '').trim(),
    status: String(formData.get('status') ?? 'draft'),
    heading: String(formData.get('heading') ?? '').trim(),
    description: description ? description : null,
    fields: {
      collectFirstName: formData.get('collectFirstName') === 'on',
      collectLastName: formData.get('collectLastName') === 'on',
      tags,
    },
    listId: listId ? listId : null,
    redirectUrl: redirectUrl ? redirectUrl : null,
    submitLabel: String(formData.get('submitLabel') ?? 'Subscribe').trim(),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  let slug: string | undefined
  let error: string | undefined
  try {
    if (id) {
      await updateForm(org.id, id, parsed.data)
    } else {
      slug = (await createForm(org.id, parsed.data)).slug
    }
  } catch (err) {
    if (!(err instanceof FormError)) throw err
    error = err.message
  }
  revalidatePath('/forms')
  if (id) revalidatePath(`/forms/${parsed.data.slug}`)
  if (error) return { error }
  if (slug) redirect(`/forms/${slug}`)
  return { ok: true }
}

export async function deleteFormAction(formData: FormData): Promise<void> {
  const { org } = await requireAdmin()
  const id = String(formData.get('id') ?? '')
  try {
    await deleteForm(org.id, id)
  } catch (err) {
    if (!(err instanceof FormError)) throw err
  }
  revalidatePath('/forms')
  redirect('/forms')
}
