import { expect, test } from 'vitest'
import { visitedSteps } from '@/lib/api/views'

// The four steps are branch, send, exit, send: the shape the branch executor test drives.
const STEP_COUNT = 4

test('a run that has not moved has visited nothing', () => {
  expect(visitedSteps([], STEP_COUNT)).toEqual([])
})

test('the step a run starts on counts as visited', () => {
  // The branch sent it to step 1, which sent it to step 2: the branch itself is still a step it visited.
  expect(visitedSteps([1, 2], STEP_COUNT)).toEqual([0, 1, 2])
})

// stepCountOf answers 0 when a snapshot is unreadable, and that run is the one worth reading.
test('an unreadable snapshot shows the path rather than hiding it', () => {
  expect(visitedSteps([1, 2], 0)).toEqual([0, 1, 2])
  expect(visitedSteps([], 0)).toEqual([])
})

test('a destination past the last step is the end of the automation, not a step', () => {
  expect(visitedSteps([3, 4], STEP_COUNT)).toEqual([0, 3])
  expect(visitedSteps([1, 2, 3, 4], STEP_COUNT)).toEqual([0, 1, 2, 3])
})
