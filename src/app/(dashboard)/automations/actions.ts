'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireOrg } from '@/lib/auth/current-user'
import { activateAutomation, archiveAutomation, AutomationError, createAutomation, pauseAutomation, updateAutomation } from '@/lib/automations/automations'
import { AutomationInputSchema } from '@/lib/automations/schemas'
import { getQueue } from '@/lib/queue/queue'

export type FormState = { error?: string; ok?: boolean }

const Fields = z.object({
  id: z.string().optional(),
  name: z.string().min(1, 'Enter a name').max(200),
  triggerType: z.enum(['event', 'list_subscribed', 'segment_entered', 'segment_exited']),
  triggerEvent: z.string().optional(),
  triggerListId: z.string().optional(),
  triggerSegmentId: z.string().optional(),
  reentry: z.enum(['once', 'always']),
  steps: z.string(),
  intent: z.enum(['save', 'activate']),
})

function parseStepsJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function triggerFrom(v: z.infer<typeof Fields>) {
  switch (v.triggerType) {
    case 'event':
      return { type: 'event', name: v.triggerEvent?.trim() ?? '' }
    case 'list_subscribed':
      return { type: 'list_subscribed', listId: v.triggerListId ?? '' }
    default:
      return { type: v.triggerType, segmentId: v.triggerSegmentId ?? '' }
  }
}

export async function saveAutomationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { org, user } = await requireOrg()
  const parsed = Fields.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const v = parsed.data
  const input = AutomationInputSchema.safeParse({
    name: v.name,
    trigger: triggerFrom(v),
    steps: parseStepsJson(v.steps) ?? [],
    reentry: v.reentry,
  })
  if (!input.success) {
    const issue = input.error.issues[0]
    return { error: issue.path[0] === 'steps' ? `Step ${Number(issue.path[1]) + 1}: ${issue.message}` : issue.message }
  }

  let id = v.id ?? ''
  let error: string | undefined
  try {
    id = id ? (await updateAutomation(org.id, id, input.data)).id : (await createAutomation(org.id, user.id, input.data)).id
    if (v.intent === 'activate') await activateAutomation(org.id, id, { queue: await getQueue() })
  } catch (err) {
    if (!(err instanceof AutomationError)) throw err
    error = err.message
  }
  revalidatePath('/automations')
  if (id) revalidatePath(`/automations/${id}`)
  if (error && !v.id && id) redirect(`/automations/${id}?error=${encodeURIComponent(error)}`)
  if (error) return { error }
  if (v.intent === 'activate' || !v.id) redirect(`/automations/${id}`)
  return { ok: true }
}

async function transition(formData: FormData, run: (organizationId: string, id: string) => Promise<unknown>) {
  const { org } = await requireOrg()
  const id = String(formData.get('id'))
  let error: string | undefined
  try {
    await run(org.id, id)
  } catch (err) {
    if (!(err instanceof AutomationError)) throw err
    error = err.message
  }
  revalidatePath('/automations')
  revalidatePath(`/automations/${id}`)
  if (error) redirect(`/automations/${id}?error=${encodeURIComponent(error)}`)
}

export async function activateAutomationAction(formData: FormData) {
  await transition(formData, async (organizationId, id) => activateAutomation(organizationId, id, { queue: await getQueue() }))
}

export async function pauseAutomationAction(formData: FormData) {
  await transition(formData, pauseAutomation)
}

export async function archiveAutomationAction(formData: FormData) {
  await transition(formData, archiveAutomation)
}
