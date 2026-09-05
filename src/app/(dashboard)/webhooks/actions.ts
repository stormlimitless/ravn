'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { WebhookEndpointState } from '@prisma/client'
import { requireAdmin } from '@/lib/auth/current-user'
import { redeliver } from '@/lib/webhooks/delivery'
import { createEndpoint, deleteEndpoint, rotateSecret, setEndpointState, updateEndpoint, WebhookError } from '@/lib/webhooks/endpoints'
import { WebhookEndpointInputSchema } from '@/lib/webhooks/schemas'
import { getQueue } from '@/lib/queue/queue'

export type FormState = { error?: string; secret?: string; ok?: boolean }

const WEBHOOK_ENDPOINT_STATES = ['active', 'disabled'] as const satisfies readonly WebhookEndpointState[]

export async function saveWebhookAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireAdmin()
  const id = String(formData.get('id') ?? '')
  const description = String(formData.get('description') ?? '').trim()
  const parsed = WebhookEndpointInputSchema.safeParse({
    url: String(formData.get('url') ?? ''),
    description: description ? description : null,
    events: formData.getAll('events').map(String),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  let secret: string | undefined
  let error: string | undefined
  try {
    if (id) {
      await updateEndpoint(org.id, id, parsed.data)
    } else {
      secret = (await createEndpoint(org.id, parsed.data)).secret
    }
  } catch (err) {
    if (!(err instanceof WebhookError)) throw err
    error = err.message
  }
  revalidatePath('/webhooks')
  if (id) revalidatePath(`/webhooks/${id}`)
  if (error) return { error }
  return secret ? { secret } : { ok: true }
}

export async function rotateSecretAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org } = await requireAdmin()
  const id = String(formData.get('id') ?? '')
  let secret: string | undefined
  let error: string | undefined
  try {
    secret = await rotateSecret(org.id, id)
  } catch (err) {
    if (!(err instanceof WebhookError)) throw err
    error = err.message
  }
  revalidatePath('/webhooks')
  revalidatePath(`/webhooks/${id}`)
  if (error) return { error }
  return { secret }
}

async function transition(formData: FormData, run: (organizationId: string, id: string) => Promise<unknown>) {
  const { org } = await requireAdmin()
  const id = String(formData.get('id'))
  let error: string | undefined
  try {
    await run(org.id, id)
  } catch (err) {
    if (!(err instanceof WebhookError)) throw err
    error = err.message
  }
  revalidatePath('/webhooks')
  revalidatePath(`/webhooks/${id}`)
  if (error) redirect(`/webhooks/${id}?error=${encodeURIComponent(error)}`)
}

export async function setWebhookStateAction(formData: FormData): Promise<void> {
  // A crafted POST can carry any string here, and an unchecked one reaches Prisma as an invalid enum value.
  const state = WEBHOOK_ENDPOINT_STATES.find((s) => s === String(formData.get('state') ?? ''))
  await transition(formData, (organizationId, id) => {
    if (!state) throw new WebhookError('invalid_state', 'Unknown endpoint state.')
    return setEndpointState(organizationId, id, state)
  })
}

export async function deleteWebhookAction(formData: FormData): Promise<void> {
  await transition(formData, deleteEndpoint)
  redirect('/webhooks')
}

export async function redeliverAction(formData: FormData): Promise<void> {
  const { org } = await requireAdmin()
  const deliveryId = String(formData.get('deliveryId') ?? '')
  const endpointId = String(formData.get('endpointId') ?? '')
  let error: string | undefined
  try {
    await redeliver(org.id, deliveryId, { queue: await getQueue() })
  } catch (err) {
    if (!(err instanceof WebhookError)) throw err
    error = err.message
  }
  revalidatePath(`/webhooks/${endpointId}`)
  if (error) redirect(`/webhooks/${endpointId}?error=${encodeURIComponent(error)}`)
}
