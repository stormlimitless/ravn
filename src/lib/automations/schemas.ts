import { z } from 'zod'
import type { TriggerType } from '@prisma/client'
import { EVENT_NAME } from '@/lib/events/name'
import { FilterSchema } from '@/lib/segments/schemas'
import { ALLOW_PRIVATE_ENV, isPrivateWebhookHost, privateWebhookUrlsAllowed } from '@/lib/webhooks/url-guard'

export const MIN_WAIT_SECONDS = 60
export const MAX_WAIT_SECONDS = 90 * 86_400

const WaitStepSchema = z.object({ type: z.literal('wait'), seconds: z.number().int().min(MIN_WAIT_SECONDS).max(MAX_WAIT_SECONDS) })

const SendStepSchema = z
  .object({
    type: z.literal('send'),
    subject: z.string().min(1).max(998),
    from: z.email().max(320),
    fromName: z.string().max(100).nullable().optional(),
    replyTo: z.email().max(320).nullable().optional(),
    templateId: z.string().min(1).nullable().optional(),
    html: z.string().min(1).max(2_000_000).nullable().optional(),
    text: z.string().max(2_000_000).nullable().optional(),
  })
  .superRefine((s, ctx) => {
    if (!!s.templateId === !!s.html) ctx.addIssue({ code: 'custom', message: 'A send step needs either a template or HTML content', path: ['html'] })
  })

const BranchStepSchema = z.object({ type: z.literal('branch'), filter: FilterSchema, then: z.number().int().min(0).max(50), otherwise: z.number().int().min(0).max(50) })
const ExitStepSchema = z.object({ type: z.literal('exit') })
const AddToListStepSchema = z.object({ type: z.literal('add_to_list'), listId: z.string().min(1, 'Choose a list') })
const RemoveFromListStepSchema = z.object({ type: z.literal('remove_from_list'), listId: z.string().min(1, 'Choose a list') })

export const WebhookStepSchema = z.object({
  type: z.literal('webhook'),
  url: z
    .url('Enter the webhook URL')
    .max(2000)
    .refine((u) => u.startsWith('https://'), 'The webhook URL must be https'),
  secret: z.string().min(16, 'A signing secret needs at least 16 characters').max(200).nullable().optional(),
})

export const StepSchema = z.union([WaitStepSchema, SendStepSchema, BranchStepSchema, ExitStepSchema, AddToListStepSchema, RemoveFromListStepSchema, WebhookStepSchema])

export const StepsSchema = z.array(StepSchema).max(50).superRefine((steps, ctx) => {
  steps.forEach((step, index) => {
    if (step.type !== 'branch') return
    for (const key of ['then', 'otherwise'] as const) {
      const target = step[key]
      // Forward-only targets keep stepIndex monotonic, which is what lets the executor's conditional-advance
      // guard stay correct for branches and what guarantees every run terminates.
      if (target <= index || target > steps.length) {
        ctx.addIssue({ code: 'custom', message: 'A branch target must point forward, at most to the end of the automation', path: [index, key] })
      }
    }
  })
})

export type WaitStep = z.infer<typeof WaitStepSchema>
export type SendStep = z.infer<typeof SendStepSchema>
export type BranchStep = z.infer<typeof BranchStepSchema>
export type ExitStep = z.infer<typeof ExitStepSchema>
export type AddToListStep = z.infer<typeof AddToListStepSchema>
export type RemoveFromListStep = z.infer<typeof RemoveFromListStepSchema>
export type WebhookStep = z.infer<typeof WebhookStepSchema>
export type Step = z.infer<typeof StepSchema>
export type { Filter } from '@/lib/segments/schemas'

export const TriggerSchema = z.union([
  z.object({ type: z.literal('event'), name: z.string().regex(EVENT_NAME, 'Event names are lowercase letters, digits, underscores and dots, starting with a letter') }),
  z.object({ type: z.literal('list_subscribed'), listId: z.string().min(1) }),
  z.object({ type: z.literal('segment_entered'), segmentId: z.string().min(1) }),
  z.object({ type: z.literal('segment_exited'), segmentId: z.string().min(1) }),
])

export type Trigger = z.infer<typeof TriggerSchema>

export const PRIVATE_WEBHOOK_MESSAGE = `The webhook URL must not point at a loopback, link-local or private address. Set ${ALLOW_PRIVATE_ENV}=true to allow one.`

export function webhookUrlAllowed(url: string): boolean {
  return privateWebhookUrlsAllowed() || !isPrivateWebhookHost(url)
}

// The private-address rule depends on the environment, so it is checked when an automation is saved
// and again when a step runs, never while parsing: a stored snapshot must stay readable after the
// setting changes.
export const AutomationInputSchema = z
  .object({
    name: z.string().min(1).max(200),
    trigger: TriggerSchema,
    steps: StepsSchema,
    reentry: z.enum(['once', 'always']).default('once'),
  })
  .superRefine((input, ctx) => {
    input.steps.forEach((step, index) => {
      if (step.type === 'webhook' && !webhookUrlAllowed(step.url)) ctx.addIssue({ code: 'custom', message: PRIVATE_WEBHOOK_MESSAGE, path: ['steps', index, 'url'] })
    })
  })

export type AutomationInput = z.infer<typeof AutomationInputSchema>

export function parseSteps(json: unknown): Step[] {
  return StepsSchema.parse(json)
}

export function triggerOf(a: { triggerType: TriggerType; triggerEvent: string | null; triggerListId: string | null; triggerSegmentId: string | null }): Trigger {
  switch (a.triggerType) {
    case 'event':
      return { type: 'event', name: a.triggerEvent ?? '' }
    case 'list_subscribed':
      return { type: 'list_subscribed', listId: a.triggerListId ?? '' }
    default:
      return { type: a.triggerType, segmentId: a.triggerSegmentId ?? '' }
  }
}
