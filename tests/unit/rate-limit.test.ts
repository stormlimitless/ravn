import { expect, test } from 'vitest'
import { slidingEstimate } from '@/lib/api/rate-limit'

test('sliding estimate weights previous window by remaining fraction', () => {
  expect(slidingEstimate(600, 0, 0)).toBe(600)
  expect(slidingEstimate(600, 0, 0.5)).toBe(300)
  expect(slidingEstimate(600, 100, 1)).toBe(100)
})
