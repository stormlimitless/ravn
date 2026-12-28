import { z } from 'zod'
import { ALLOW_PRIVATE_ENV, isPrivateWebhookHost, privateWebhookUrlsAllowed } from './url-guard'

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
  'campaign.paused',
  'automation.run.completed',
  'automation.run.failed',
  'automation.run.stopped',
] as const

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number]

export const WebhookEndpointInputSchema = z.object({
  url: z
    .url()
    .max(2000)
    .refine((u) => u.startsWith('https://') || u.startsWith('http://'), 'The URL must be http or https')
    .refine(
      (u) => privateWebhookUrlsAllowed() || !isPrivateWebhookHost(u),
      `The URL must not point at a loopback, link-local or private address. Set ${ALLOW_PRIVATE_ENV}=true to allow one.`,
    ),
  description: z.string().max(200).nullable().default(null),
  events: z.array(z.enum(WEBHOOK_EVENT_TYPES)).max(WEBHOOK_EVENT_TYPES.length),
})

export type WebhookEndpointInput = z.infer<typeof WebhookEndpointInputSchema>
