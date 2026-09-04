'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/current-user'
import { createApiKey, revokeApiKey } from '@/lib/auth/api-keys'

export async function createApiKeyAction(
  _prev: { token?: string; error?: string },
  formData: FormData,
): Promise<{ token?: string; error?: string }> {
  const { org } = await requireAdmin()
  const name = String(formData.get('name') ?? '').trim()
  if (!name) return { error: 'Name is required.' }
  const { token } = await createApiKey(org.id, name)
  revalidatePath('/api-keys')
  return { token }
}

export async function revokeApiKeyAction(formData: FormData) {
  const { org } = await requireAdmin()
  await revokeApiKey(org.id, String(formData.get('id')))
  revalidatePath('/api-keys')
}
