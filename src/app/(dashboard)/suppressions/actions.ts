'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { addSuppression, removeSuppression } from '@/lib/email/suppression'

export async function addSuppressionAction(formData: FormData) {
  const { org } = await requireOrg()
  const email = z.email().safeParse(String(formData.get('email') ?? '').trim())
  if (!email.success) redirect('/suppressions?error=invalid_email')
  await addSuppression(org.id, email.data, 'manual')
  revalidatePath('/suppressions')
}

export async function removeSuppressionAction(formData: FormData) {
  const { org } = await requireOrg()
  await removeSuppression(org.id, String(formData.get('email')))
  revalidatePath('/suppressions')
}
