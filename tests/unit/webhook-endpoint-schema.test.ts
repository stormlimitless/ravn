import { expect, test } from 'vitest'
import { WebhookEndpointInputSchema } from '@/lib/webhooks/schemas'

test('accepts a valid input', () => {
  const parsed = WebhookEndpointInputSchema.parse({ url: 'https://example.test/hook', description: 'Orders', events: ['message.bounce', 'campaign.sent'] })
  expect(parsed.url).toBe('https://example.test/hook')
  expect(parsed.description).toBe('Orders')
  expect(parsed.events).toEqual(['message.bounce', 'campaign.sent'])
})

test('rejects a non-http(s) URL', () => {
  expect(WebhookEndpointInputSchema.safeParse({ url: 'ftp://example.test/hook', description: null, events: [] }).success).toBe(false)
})

test('rejects an unknown event type', () => {
  expect(WebhookEndpointInputSchema.safeParse({ url: 'https://example.test/hook', description: null, events: ['message.unknown'] }).success).toBe(false)
})

test('rejects a description longer than 200 characters', () => {
  expect(WebhookEndpointInputSchema.safeParse({ url: 'https://example.test/hook', description: 'x'.repeat(201), events: [] }).success).toBe(false)
})
