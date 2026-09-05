'use server'

import { revalidatePath } from 'next/cache'
import { requireOrg } from '@/lib/auth/current-user'
import { mappingFromForm, startImport } from '@/lib/contacts/csv-import'
import { getQueue } from '@/lib/queue/queue'

export type FormState = { error?: string; ok?: boolean }

export async function startImportAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const importId = String(formData.get('importId'))
  const entries = [...formData.entries()].filter((e): e is [string, string] => typeof e[1] === 'string')
  const mapping = mappingFromForm(entries)
  if (!mapping.ok) return { error: mapping.error }
  const listId = String(formData.get('listId') ?? '') || null
  const started = await startImport(org.id, importId, { mapping: mapping.mapping, listId }, { queue: await getQueue() })
  if (!started) return { error: 'This import has already been started or the list no longer exists.' }
  revalidatePath(`/contacts/import/${importId}`)
  return { ok: true }
}
