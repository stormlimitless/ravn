'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth/current-user'
import { addIdentity, defaultSetupDeps, refreshAccount, refreshIdentity, removeIdentity, setDefaultIdentity, setMailFromDomain, setupEventPublishing } from '@/lib/ses/setup'

// Only the AWS error name reaches the URL: the message can carry account identifiers and is attacker-influenced.
// The name is a bounded error code, but it is still truncated because nothing guarantees that.
function fail(err: unknown): never {
  console.error('SES action failed:', err)
  const name = err instanceof Error ? err.name : 'Error'
  redirect(`/ses?error=${encodeURIComponent(name.slice(0, 64))}`)
}

export async function addIdentityAction(formData: FormData) {
  const { org } = await requireAdmin()
  const value = String(formData.get('value') ?? '').trim()
  if (!value) redirect('/ses?error=invalid_identity')
  try {
    await addIdentity(org.id, value, defaultSetupDeps)
  } catch (err) {
    fail(err)
  }
  revalidatePath('/ses')
}

export async function refreshIdentityAction(formData: FormData) {
  const { org } = await requireAdmin()
  await refreshIdentity(org.id, String(formData.get('id')), defaultSetupDeps)
  revalidatePath('/ses')
}

export async function setDefaultIdentityAction(formData: FormData) {
  const { org } = await requireAdmin()
  await setDefaultIdentity(org.id, String(formData.get('id')))
  revalidatePath('/ses')
}

export async function removeIdentityAction(formData: FormData) {
  const { org } = await requireAdmin()
  try {
    await removeIdentity(org.id, String(formData.get('id')), defaultSetupDeps)
  } catch (err) {
    fail(err)
  }
  revalidatePath('/ses')
}

export async function setMailFromAction(formData: FormData) {
  const { org } = await requireAdmin()
  const domain = String(formData.get('mailFromDomain') ?? '').trim()
  if (!domain) return
  try {
    await setMailFromDomain(org.id, String(formData.get('id')), domain, defaultSetupDeps)
  } catch (err) {
    fail(err)
  }
  revalidatePath('/ses')
}

export async function setupEventsAction() {
  const { org } = await requireAdmin()
  await setupEventPublishing(org.id, defaultSetupDeps)
  revalidatePath('/ses')
}

export async function refreshAccountAction() {
  const { org } = await requireAdmin()
  try {
    await refreshAccount(org.id, defaultSetupDeps)
  } catch (err) {
    fail(err)
  }
  revalidatePath('/ses')
}
