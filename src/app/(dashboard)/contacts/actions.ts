'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireOrg } from '@/lib/auth/current-user'
import { ContactError, ContactInputSchema, ProfileSchema, deleteContact, deleteContacts, getContact, unsubscribeContact, unsubscribeContacts, updateContactProfile, updateContactTags, upsertContact } from '@/lib/contacts/contacts'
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

/** The ticked rows, de-duplicated. `null` means the form posted a selection worth refusing. */
function selectedIds(formData: FormData): string[] | null {
  const ids = [...new Set(formData.getAll('ids').map(String).filter(Boolean))]
  return ids.length === 0 || ids.length > BULK_MAX ? null : ids
}

const refused = (): FormState => ({ error: `Select between one and ${BULK_MAX} contacts.` })

export async function tagContactsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const ids = selectedIds(formData)
  if (!ids) return refused()
  let tagged: number
  try {
    tagged = await tagContacts(org.id, ids, String(formData.get('tag') ?? ''))
  } catch (err) {
    if (!(err instanceof TagError)) throw err
    return { error: err.message }
  }
  revalidatePath('/contacts')
  for (const id of ids) revalidatePath(`/contacts/${id}`)
  // Contacts already at the tag ceiling are skipped rather than failing the whole batch.
  if (tagged === 0) return { error: 'No contacts could take that tag.' }
  return { ok: true }
}

export async function unsubscribeContactsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const ids = selectedIds(formData)
  if (!ids) return refused()
  const unsubscribed = await unsubscribeContacts(org.id, ids)
  revalidatePath('/contacts')
  for (const id of ids) revalidatePath(`/contacts/${id}`)
  if (unsubscribed === 0) return { error: 'Those contacts could not be found.' }
  return { ok: true }
}

export async function deleteContactsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const ids = selectedIds(formData)
  if (!ids) return refused()
  const removed = await deleteContacts(org.id, ids)
  // Only the list: the detail pages of deleted contacts have nothing left to revalidate.
  revalidatePath('/contacts')
  if (removed === 0) return { error: 'Those contacts could not be found.' }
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

/** Attribute rows arrive as parallel `key`/`value` fields; a value that round-trips as a number or boolean is stored as one, so `00123` stays text. */
function attributesFrom(formData: FormData): Record<string, unknown> {
  const keys = formData.getAll('key').map((k) => String(k).trim())
  const values = formData.getAll('value').map(String)
  const out: Record<string, unknown> = {}
  keys.forEach((key, i) => {
    if (!key) return
    const raw = values[i] ?? ''
    out[key] = raw === 'true' ? true : raw === 'false' ? false : raw !== '' && String(Number(raw)) === raw ? Number(raw) : raw
  })
  return out
}

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  const keys = formData.getAll('key').map((k) => String(k).trim()).filter(Boolean)
  if (new Set(keys).size !== keys.length) return { error: 'Two attributes have the same name.' }
  const parsed = ProfileSchema.safeParse({ firstName: formData.get('firstName') ?? '', lastName: formData.get('lastName') ?? '', attributes: attributesFrom(formData) })
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the fields and try again.' }
  if (!(await updateContactProfile(org.id, id, parsed.data))) return { error: 'This contact no longer exists.' }
  revalidatePath(`/contacts/${id}`)
  return { ok: true }
}
