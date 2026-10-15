'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireOrg } from '@/lib/auth/current-user'
import { deleteTag, renameTag, TagError } from '@/lib/contacts/tags'

function revalidate() {
  revalidatePath('/audience/tags')
  revalidatePath('/audience')
  revalidatePath('/contacts')
}

export async function renameTagAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  let error: string | undefined
  try {
    await renameTag(org.id, String(formData.get('from') ?? ''), String(formData.get('to') ?? ''))
  } catch (err) {
    if (!(err instanceof TagError)) throw err
    error = err.message
  }
  revalidate()
  if (error) redirect(`/audience/tags?error=${encodeURIComponent(error)}`)
}

export async function deleteTagAction(formData: FormData): Promise<void> {
  const { org } = await requireOrg()
  let error: string | undefined
  try {
    await deleteTag(org.id, String(formData.get('name') ?? ''))
  } catch (err) {
    if (!(err instanceof TagError)) throw err
    error = err.message
  }
  revalidate()
  if (error) redirect(`/audience/tags?error=${encodeURIComponent(error)}`)
}
