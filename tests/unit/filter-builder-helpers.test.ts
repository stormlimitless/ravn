import { expect, test } from 'vitest'
import { blankCondition, countConditions } from '@/app/(dashboard)/segments/filter-builder'
import { FilterSchema } from '@/lib/segments/schemas'

test('every blank condition is valid against the schema', () => {
  // blankCondition('list') needs a list id; the component always passes a real one, the test a placeholder.
  for (const kind of ['attribute', 'tag', 'list', 'status', 'created', 'event', 'engagement'] as const) {
    expect(FilterSchema.safeParse({ all: [blankCondition(kind, 'placeholder')] }).success, kind).toBe(true)
  }
})

test('counts conditions across nested groups', () => {
  expect(countConditions({ all: [] })).toBe(0)
  expect(countConditions({ all: [blankCondition('tag'), { any: [blankCondition('tag'), blankCondition('tag')] }] })).toBe(3)
})
