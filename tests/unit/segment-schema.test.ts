import { expect, test } from 'vitest'
import { FilterSchema, MAX_FILTER_CONDITIONS } from '@/lib/segments/schemas'

const tag = (value: string) => ({ kind: 'tag' as const, op: 'has' as const, value })

test('accepts an empty all and an empty any', () => {
  expect(FilterSchema.safeParse({ all: [] }).success).toBe(true)
  expect(FilterSchema.safeParse({ any: [] }).success).toBe(true)
})

test('rejects an object carrying both all and any, or neither', () => {
  expect(FilterSchema.safeParse({ all: [], any: [] }).success).toBe(false)
  expect(FilterSchema.safeParse({}).success).toBe(false)
})

test('accepts nesting up to depth 3 and rejects depth 4', () => {
  expect(FilterSchema.safeParse({ all: [{ any: [{ all: [tag('a')] }] }] }).success).toBe(true)
  expect(FilterSchema.safeParse({ all: [{ any: [{ all: [{ any: [tag('a')] }] }] }] }).success).toBe(false)
})

test('rejects more than the maximum number of conditions', () => {
  const many = Array.from({ length: MAX_FILTER_CONDITIONS + 1 }, (_, i) => tag(`t${i}`))
  expect(FilterSchema.safeParse({ all: many }).success).toBe(false)
  expect(FilterSchema.safeParse({ all: many.slice(0, MAX_FILTER_CONDITIONS) }).success).toBe(true)
})

test('an attribute value is required except for the existence operators', () => {
  expect(FilterSchema.safeParse({ all: [{ kind: 'attribute', path: 'plan', op: 'eq' }] }).success).toBe(false)
  expect(FilterSchema.safeParse({ all: [{ kind: 'attribute', path: 'plan', op: 'exists' }] }).success).toBe(true)
  expect(FilterSchema.safeParse({ all: [{ kind: 'attribute', path: 'plan', op: 'exists', value: 'x' }] }).success).toBe(false)
})

test('a numeric operator requires a numeric value', () => {
  expect(FilterSchema.safeParse({ all: [{ kind: 'attribute', path: 'seats', op: 'gt', value: '5' }] }).success).toBe(true)
  expect(FilterSchema.safeParse({ all: [{ kind: 'attribute', path: 'seats', op: 'gt', value: '-2.5' }] }).success).toBe(true)
  expect(FilterSchema.safeParse({ all: [{ kind: 'attribute', path: 'seats', op: 'gt', value: 'five' }] }).success).toBe(false)
})

test('rejects an attribute path that is not a dotted identifier of at most three segments', () => {
  expect(FilterSchema.safeParse({ all: [{ kind: 'attribute', path: 'a.b.c', op: 'exists' }] }).success).toBe(true)
  expect(FilterSchema.safeParse({ all: [{ kind: 'attribute', path: 'a.b.c.d', op: 'exists' }] }).success).toBe(false)
  expect(FilterSchema.safeParse({ all: [{ kind: 'attribute', path: "a'; drop table", op: 'exists' }] }).success).toBe(false)
  expect(FilterSchema.safeParse({ all: [{ kind: 'attribute', path: '1abc', op: 'exists' }] }).success).toBe(false)
})

test('rejects an unknown event name shape and accepts a valid one', () => {
  expect(FilterSchema.safeParse({ all: [{ kind: 'event', op: 'did', name: 'order.placed', withinDays: 30, atLeast: 2 }] }).success).toBe(true)
  expect(FilterSchema.safeParse({ all: [{ kind: 'event', op: 'did', name: 'Order Placed', withinDays: null, atLeast: 1 }] }).success).toBe(false)
})

test('rejects an empty status list and deduplicates a repeated one', () => {
  expect(FilterSchema.safeParse({ all: [{ kind: 'status', value: [] }] }).success).toBe(false)
  const parsed = FilterSchema.parse({ all: [{ kind: 'status', value: ['active', 'active', 'bounced'] }] })
  expect((parsed as { all: Array<{ value: string[] }> }).all[0].value).toEqual(['active', 'bounced'])
})

test('rejects a day count outside one to 3650', () => {
  expect(FilterSchema.safeParse({ all: [{ kind: 'created', op: 'within_days', days: 0 }] }).success).toBe(false)
  expect(FilterSchema.safeParse({ all: [{ kind: 'created', op: 'within_days', days: 3651 }] }).success).toBe(false)
  expect(FilterSchema.safeParse({ all: [{ kind: 'created', op: 'within_days', days: 1 }] }).success).toBe(true)
})
