'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireOrg } from '@/lib/auth/current-user'
import { ContactError, ContactInputSchema, deleteContact, getContact, unsubscribeContact, updateContactTags, upsertContact } from '@/lib/contacts/contacts'
import { getListById } from '@/lib/contacts/lists'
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
