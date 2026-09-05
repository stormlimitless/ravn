import { z } from 'zod'

export const WEBHOOK_EVENT_TYPES = [
  'message.send',
  'message.delivery',
  'message.bounce',
  'message.complaint',
  'message.reject',
  'message.open',
  'message.click',
  'message.renderingFailure',
  'message.unsubscribe',
  'campaign.sent',
  'automation.run.completed',
  'automation.run.failed',
  'automation.run.stopped',
] as const

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number]

export const WebhookEndpointInputSchema = z.object({
  url: z.url().max(2000).refine((u) => u.startsWith('https://') || u.startsWith('http://'), 'The URL must be http or https'),
  description: z.string().max(200).nullable().default(null),
  events: z.array(z.enum(WEBHOOK_EVENT_TYPES)).max(WEBHOOK_EVENT_TYPES.length),
})

export type WebhookEndpointInput = z.infer<typeof WebhookEndpointInputSchema>
