'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireAdmin, requireOrg } from '@/lib/auth/current-user'
import { createInvitation } from '@/lib/auth/invitations'
import { MemberError, removeMember, updateMemberRole, updateOrganization } from '@/lib/auth/members'
import { setSignupEnabled } from '@/lib/auth/users'
import { SUNSET_CHOICES } from '@/lib/contacts/list-cleanup'
import { clearAwsCredentials, saveAwsCredentials } from '@/lib/ses/setup'

const OrgSchema = z.object({
  name: z.string().min(1).max(100),
  defaultFrom: z.union([z.email(), z.literal('')]).optional(),
  defaultFromName: z.string().max(100).optional(),
  // Braces would be read as Handlebars once the address is spliced into a campaign footer.
  postalAddress: z.string().max(300).regex(/^[^{}<>]*$/).optional(),
  sunsetAfter: z.enum(['off', ...SUNSET_CHOICES.map(String)]).optional(),
  archiveEnabled: z.literal('on').optional(),
})
const CredentialsSchema = z.object({ accessKeyId: z.string().min(16).max(128), secretAccessKey: z.string().min(16).max(128), region: z.string().regex(/^[a-z]{2}-[a-z]+-\d$/) })
const InviteSchema = z.object({ email: z.email(), role: z.enum(['admin', 'member']) })

export async function updateOrganizationAction(formData: FormData) {
  const { org } = await requireAdmin()
  const parsed = OrgSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) redirect('/settings?error=invalid_organization')
  const { sunsetAfter, archiveEnabled, ...rest } = parsed.data
  await updateOrganization(org.id, { ...rest, archiveEnabled: archiveEnabled === 'on', sunsetAfter: sunsetAfter === undefined ? undefined : sunsetAfter === 'off' ? null : Number(sunsetAfter) })
  revalidatePath('/settings')
}

export async function saveAwsCredentialsAction(formData: FormData) {
  const { org } = await requireAdmin()
  const parsed = CredentialsSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) redirect('/settings?error=invalid_credentials')
  await saveAwsCredentials(org.id, parsed.data)
  revalidatePath('/settings')
  revalidatePath('/ses')
}

export async function clearAwsCredentialsAction() {
  const { org } = await requireAdmin()
  await clearAwsCredentials(org.id)
  revalidatePath('/settings')
}

export async function inviteAction(
  _prev: { link?: string; error?: string },
  formData: FormData,
): Promise<{ link?: string; error?: string }> {
  const { org } = await requireAdmin()
  const parsed = InviteSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: 'Enter a valid email and role.' }
  const { token } = await createInvitation(org.id, parsed.data.email, parsed.data.role)
  revalidatePath('/settings')
  return { link: `${(process.env.PUBLIC_URL ?? '').replace(/\/$/, '')}/invite/${token}` }
}

export async function updateRoleAction(formData: FormData) {
  const { org, user, role: actorRole } = await requireAdmin()
  const role = String(formData.get('role'))
  if (role !== 'owner' && role !== 'admin' && role !== 'member') return
  try {
    await updateMemberRole(org.id, String(formData.get('userId')), role, { userId: user.id, role: actorRole })
  } catch (err) {
    if (!(err instanceof MemberError)) throw err
  }
  revalidatePath('/settings')
}

export async function setSignupEnabledAction(formData: FormData) {
  const { role } = await requireOrg()
  if (role !== 'owner') return
  await setSignupEnabled(formData.get('signupEnabled') === 'true')
  revalidatePath('/settings')
}

export async function removeMemberAction(formData: FormData) {
  const { org, user, role } = await requireOrg()
  const target = String(formData.get('userId'))
  if (target !== user.id && role === 'member') return
  try {
    await removeMember(org.id, target, { userId: user.id, role })
  } catch (err) {
    if (!(err instanceof MemberError)) throw err
  }
  revalidatePath('/settings')
}
