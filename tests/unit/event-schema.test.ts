import { expect, test } from 'vitest'
import { EventInputSchema } from '@/lib/events/events'

test('accepts a valid event and defaults properties', () => {
  const parsed = EventInputSchema.parse({ email: 'A@x.io', name: 'order.created' })
  expect(parsed.properties).toEqual({})
  expect(parsed.occurredAt).toBeUndefined()
  expect(EventInputSchema.parse({ email: 'a@x.io', name: 'trial_started', occurredAt: '2026-09-05T10:00:00Z' }).occurredAt).toEqual(new Date('2026-09-05T10:00:00Z'))
})

test('rejects bad names and oversized properties', () => {
  for (const name of ['Order.Created', '1st', 'has space', 'a'.repeat(65), '']) {
    expect(EventInputSchema.safeParse({ email: 'a@x.io', name }).success, name).toBe(false)
  }
  expect(EventInputSchema.safeParse({ email: 'a@x.io', name: 'ok', properties: { big: 'x'.repeat(17_000) } }).success).toBe(false)
  expect(EventInputSchema.safeParse({ email: 'a@x.io', name: 'ok', properties: ['not', 'an', 'object'] }).success).toBe(false)
  expect(EventInputSchema.safeParse({ email: 'nope', name: 'ok' }).success).toBe(false)
})
