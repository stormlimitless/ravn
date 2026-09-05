import { z } from 'zod'
import type { TriggerType } from '@prisma/client'
import { EVENT_NAME } from '@/lib/events/events'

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

export const StepSchema = z.union([WaitStepSchema, SendStepSchema])
export const StepsSchema = z.array(StepSchema).max(50)

export type WaitStep = z.infer<typeof WaitStepSchema>
export type SendStep = z.infer<typeof SendStepSchema>
export type Step = z.infer<typeof StepSchema>

export const TriggerSchema = z.union([
  z.object({ type: z.literal('event'), name: z.string().regex(EVENT_NAME, 'Event names are lowercase letters, digits, underscores and dots, starting with a letter') }),
  z.object({ type: z.literal('list_subscribed'), listId: z.string().min(1) }),
])

export type Trigger = z.infer<typeof TriggerSchema>

export const AutomationInputSchema = z.object({
  name: z.string().min(1).max(200),
  trigger: TriggerSchema,
  steps: StepsSchema,
  reentry: z.enum(['once', 'always']).default('once'),
})

export type AutomationInput = z.infer<typeof AutomationInputSchema>

export function parseSteps(json: unknown): Step[] {
  return StepsSchema.parse(json)
}

export function triggerOf(a: { triggerType: TriggerType; triggerEvent: string | null; triggerListId: string | null }): Trigger {
  return a.triggerType === 'event' ? { type: 'event', name: a.triggerEvent ?? '' } : { type: 'list_subscribed', listId: a.triggerListId ?? '' }
}
