import { expect, test } from 'vitest'
import { StepsSchema } from '@/lib/automations/schemas'
import { sendStep } from '../helpers/automation'

const branch = (then: number, otherwise: number) => ({ type: 'branch' as const, filter: { all: [] }, then, otherwise })

test('accepts forward targets and a target equal to the step count', () => {
  expect(StepsSchema.safeParse([branch(1, 2), sendStep(), sendStep()]).success).toBe(true)
  expect(StepsSchema.safeParse([branch(1, 3), sendStep(), sendStep()]).success).toBe(true)
})

test('rejects a backward target, a self target and an out-of-range target', () => {
  expect(StepsSchema.safeParse([sendStep(), branch(0, 2), sendStep()]).success).toBe(false)
  expect(StepsSchema.safeParse([branch(0, 1), sendStep()]).success).toBe(false)
  expect(StepsSchema.safeParse([branch(1, 4), sendStep(), sendStep()]).success).toBe(false)
})

test('accepts an exit step anywhere', () => {
  expect(StepsSchema.safeParse([sendStep(), { type: 'exit' }]).success).toBe(true)
})

test('rejects a branch whose filter is invalid', () => {
  expect(StepsSchema.safeParse([{ type: 'branch', filter: { all: [{ kind: 'attribute', path: '1bad', op: 'exists' }] }, then: 1, otherwise: 1 }, sendStep()]).success).toBe(false)
})

test('a steps array with no branch parses exactly as before', () => {
  expect(StepsSchema.safeParse([sendStep(), { type: 'wait', seconds: 60 }, sendStep()]).success).toBe(true)
})
