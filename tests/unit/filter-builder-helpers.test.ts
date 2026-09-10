import { expect, test } from 'vitest'
import { blankCondition, countConditions, withAttributeOp } from '@/app/(dashboard)/segments/filter-builder'
import { FilterSchema } from '@/lib/segments/schemas'

test('every blank condition is valid against the schema', () => {
  // blankCondition('list') needs a list id; the component always passes a real one, the test a placeholder.
  for (const kind of ['attribute', 'tag', 'list', 'status', 'created', 'event', 'engagement'] as const) {
    expect(FilterSchema.safeParse({ all: [blankCondition(kind, 'placeholder')] }).success, kind).toBe(true)
  }
})

// The value input is hidden for the existence operators, so a value left behind by the previous
// operator would make the condition permanently unsaveable with no way to clear it.
test('switching to an existence operator drops the value, and back again restores one', () => {
  const eq = { kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' } as const
  for (const op of ['exists', 'not_exists'] as const) {
    const existence = withAttributeOp(eq, op)
    expect(existence).not.toHaveProperty('value')
    expect(FilterSchema.safeParse({ all: [existence] }).success, op).toBe(true)
    expect(FilterSchema.safeParse({ all: [withAttributeOp(existence as typeof eq, 'contains')] }).success, op).toBe(true)
  }
})

test('counts conditions across nested groups', () => {
  expect(countConditions({ all: [] })).toBe(0)
  expect(countConditions({ all: [blankCondition('tag'), { any: [blankCondition('tag'), blankCondition('tag')] }] })).toBe(3)
})
