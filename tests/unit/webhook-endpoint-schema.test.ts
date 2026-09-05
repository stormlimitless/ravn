import { afterEach, expect, test } from 'vitest'
import { WebhookEndpointInputSchema } from '@/lib/webhooks/schemas'

const parseUrl = (url: string) => WebhookEndpointInputSchema.safeParse({ url, description: null, events: [] })

afterEach(() => {
  delete process.env.RAVN_ALLOW_PRIVATE_WEBHOOK_URLS
})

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

test('accepts a public URL and rejects loopback, link-local and private literals', () => {
  expect(parseUrl('https://example.test/hook').success).toBe(true)
  for (const url of ['http://127.0.0.1/hook', 'http://localhost/hook', 'http://app.localhost/hook', 'http://169.254.169.254/', 'http://10.1.2.3/', 'http://172.16.0.1/', 'http://192.168.1.1/', 'http://[::1]/']) {
    expect(parseUrl(url).success, url).toBe(false)
  }
})

test('names the escape hatch in the message', () => {
  const parsed = parseUrl('http://127.0.0.1/hook')
  expect(parsed.success).toBe(false)
  expect(parsed.error!.issues[0].message).toContain('RAVN_ALLOW_PRIVATE_WEBHOOK_URLS')
})

test('the opt-out env var allows a private target', () => {
  process.env.RAVN_ALLOW_PRIVATE_WEBHOOK_URLS = 'true'
  expect(parseUrl('http://127.0.0.1/hook').success).toBe(true)
  expect(parseUrl('http://[::1]/').success).toBe(true)
})
