'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { deleteContact, getContact, unsubscribeContact, updateContactTags, upsertContact } from '@/lib/contacts/contacts'
import { getListById } from '@/lib/contacts/lists'
import { resubscribeToList, unsubscribeFromList } from '@/lib/contacts/memberships'

export async function createContactAction(formData: FormData) {
  const { org } = await requireOrg()
  const email = z.email().safeParse(String(formData.get('email') ?? '').trim())
  if (!email.success) redirect('/contacts?error=invalid_email')
  const { contact } = await upsertContact(org.id, { email: email.data, source: 'manual' })
  redirect(`/contacts/${contact.id}`)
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
