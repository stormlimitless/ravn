import { expect, test } from 'vitest'
import { remapDelete, remapInsert, remapMove } from '@/lib/automations/remap'
import { sendStep } from '../helpers/automation'
import type { Step } from '@/lib/automations/schemas'

const branch = (then: number, otherwise: number): Step => ({ type: 'branch', filter: { all: [] }, then, otherwise })
const targets = (steps: Step[]) => steps.filter((s): s is Extract<Step, { type: 'branch' }> => s.type === 'branch').map((s) => [s.then, s.otherwise])

test('inserting before a target shifts it', () => {
  const { steps, ok } = remapInsert([branch(1, 2), sendStep(), sendStep()], 1, sendStep())
  expect(ok).toBe(true)
  expect(targets(steps)).toEqual([[2, 3]])
})

test('inserting after every target leaves targets alone', () => {
  const { steps } = remapInsert([branch(1, 2), sendStep(), sendStep()], 3, sendStep())
  expect(targets(steps)).toEqual([[1, 2]])
})

test('appending keeps an end-of-automation target pointing at the end', () => {
  const { steps } = remapInsert([branch(1, 2), sendStep()], 2, sendStep())
  expect(targets(steps)).toEqual([[1, 3]])
})

test('moving a step rewrites targets to follow it', () => {
  const { steps, ok } = remapMove([branch(1, 3), sendStep(), sendStep(), sendStep()], 3, 1)
  expect(ok).toBe(true)
  expect(targets(steps)).toEqual([[2, 1]])
})

test('deleting a step shifts later targets down', () => {
  const { steps, ok } = remapDelete([branch(2, 3), sendStep(), sendStep(), sendStep()], 1)
  expect(ok).toBe(true)
  expect(targets(steps)).toEqual([[1, 2]])
})

// Refusing beats silently repointing: a branch that quietly jumps somewhere else is worse than a blocked delete.
test('deleting a step a branch points at is refused', () => {
  const { ok } = remapDelete([branch(1, 2), sendStep(), sendStep()], 1)
  expect(ok).toBe(false)
})

test('a move that would put a target behind its branch is refused', () => {
  const { ok } = remapMove([sendStep(), branch(2, 3), sendStep(), sendStep()], 1, 3)
  expect(ok).toBe(false)
})
