'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireOrg } from '@/lib/auth/current-user'
import { ContactError, ContactInputSchema, deleteContact, deleteContacts, getContact, unsubscribeContact, unsubscribeContacts, updateContactTags, upsertContact } from '@/lib/contacts/contacts'
import { getListById } from '@/lib/contacts/lists'
import { tagContacts, TagError } from '@/lib/contacts/tags'
import { resubscribeToList, unsubscribeFromList } from '@/lib/contacts/memberships'

export async function createContactAction(formData: FormData) {
  const { org } = await requireOrg()
  const field = (name: string) => String(formData.get(name) ?? '').trim() || undefined
  const list = field('list')
  // Parsed through the same schema the API and the CSV importer use, so a hand-posted form
  // cannot write a name or an address longer than those paths allow.
  const input = ContactInputSchema.safeParse({
    email: field('email'),
    firstName: field('firstName'),
    lastName: field('lastName'),
    lists: list ? [list] : undefined,
    source: 'manual',
  })
  if (!input.success) {
    const onEmail = input.error.issues.some((i) => i.path[0] === 'email')
    redirect(`/contacts?error=${onEmail ? 'invalid_email' : 'invalid_contact'}`)
  }
  // The list was picked from a select of real lists, so this only fires if it was deleted
  // between rendering the dialog and submitting it.
  const created = await upsertContact(org.id, input.data).catch((err: unknown) => {
    if (err instanceof ContactError && err.code === 'list_not_found') redirect('/contacts?error=list_not_found')
    throw err
  })
  redirect(`/contacts/${created.contact.id}`)
}

export type FormState = { error?: string; ok?: boolean }

/**
 * Selection only ever spans one page of the list, so this is a generous ceiling on a hand-posted
 * form rather than a limit the UI can reach.
 */
const BULK_MAX = 100

/**
 * One action for all three bulk operations: they share the selected ids and a single
 * `useActionState` in the toolbar, and differ only in which verb the clicked button submits.
 */
export async function bulkContactsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const ids = [...new Set(formData.getAll('ids').map(String).filter(Boolean))]
  if (ids.length === 0) return { error: 'Select at least one contact.' }
  if (ids.length > BULK_MAX) return { error: `Select at most ${BULK_MAX} contacts at a time.` }

  const intent = String(formData.get('intent') ?? '')
  let touched: number
  switch (intent) {
    case 'tag': {
      try {
        touched = await tagContacts(org.id, ids, String(formData.get('tag') ?? ''))
      } catch (err) {
        if (!(err instanceof TagError)) throw err
        return { error: err.message }
      }
      break
    }
    case 'unsubscribe':
      touched = await unsubscribeContacts(org.id, ids)
      break
    case 'delete':
      touched = await deleteContacts(org.id, ids)
      break
    default:
      return { error: 'Choose what to do with the selected contacts.' }
  }

  revalidatePath('/contacts')
  for (const id of ids) revalidatePath(`/contacts/${id}`)
  if (touched === 0) return { error: 'Those contacts could not be found.' }
  return { ok: true }
}

export async function addTagAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  const tag = String(formData.get('tag') ?? '').trim()
  if (!tag || tag.length > 64) redirect(`/contacts/${id}?error=invalid_tag`)
  const contact = await getContact(org.id, id)
  if (!contact) redirect('/contacts')
  await updateContactTags(org.id, id, [...contact.tags, tag])
  revalidatePath(`/contacts/${id}`)
}

export async function removeTagAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  const tag = String(formData.get('tag'))
  const contact = await getContact(org.id, id)
  if (!contact) redirect('/contacts')
  await updateContactTags(org.id, id, contact.tags.filter((t) => t !== tag))
  revalidatePath(`/contacts/${id}`)
}

export async function setMembershipAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  const listId = String(formData.get('listId'))
  const [contact, list] = await Promise.all([getContact(org.id, id), getListById(org.id, listId)])
  if (contact && list) {
    if (formData.get('action') === 'subscribe') await resubscribeToList(org.id, id, listId)
    else await unsubscribeFromList(org.id, id, listId)
  }
  revalidatePath(`/contacts/${id}`)
}

export async function unsubscribeAllAction(formData: FormData) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  await unsubscribeContact(org.id, id)
  revalidatePath(`/contacts/${id}`)
}

export async function deleteContactAction(formData: FormData) {
  const { org } = await requireOrg()
  await deleteContact(org.id, String(formData.get('id')))
  revalidatePath('/contacts')
  redirect('/contacts')
}
