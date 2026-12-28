'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { prisma } from '@/lib/db/prisma'
import { createList, getList, ListError } from '@/lib/contacts/lists'
import { unsubscribeFromList } from '@/lib/contacts/memberships'

const Schema = z.object({ name: z.string().min(1).max(100), description: z.string().max(500).optional() })

export async function createListAction(formData: FormData) {
  const { org } = await requireOrg()
  const parsed = Schema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) redirect('/lists?error=invalid_list')
  let slug: string
  try {
    slug = (await createList(org.id, { name: parsed.data.name, description: parsed.data.description || null })).slug
  } catch (err) {
    if (err instanceof ListError) redirect(`/lists?error=${err.code === 'slug_taken' ? 'slug_taken' : 'invalid_list'}`)
    throw err
  }
  redirect(`/lists/${slug}`)
}

export async function setDoubleOptInAction(formData: FormData) {
  const { org } = await requireOrg()
  const slug = String(formData.get('slug'))
  const enabled = formData.get('doubleOptIn') === 'on'
  // The confirmation email goes out from the default sender, so without one every signup would stall as pending.
  if (enabled && !org.defaultFrom) redirect(`/lists/${slug}?error=double_opt_in_needs_sender`)
  await prisma.list.updateMany({ where: { organizationId: org.id, slug }, data: { doubleOptIn: enabled } })
  revalidatePath(`/lists/${slug}`)
}

export async function removeMemberAction(formData: FormData) {
  const { org } = await requireOrg()
  const slug = String(formData.get('slug'))
  const list = await getList(org.id, slug)
  if (list) await unsubscribeFromList(org.id, String(formData.get('contactId')), list.id)
  revalidatePath(`/lists/${slug}`)
}
