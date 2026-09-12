import { expect, test } from 'vitest'
import { sparklinePoints, SPARKLINE_HEIGHT, SPARKLINE_WIDTH } from '@/components/sparkline'

test('no values draw nothing', () => {
  expect(sparklinePoints([])).toBe('')
})

test('the series spans the full box, lowest at the bottom', () => {
  expect(sparklinePoints([0, 10])).toBe(`0.00,${SPARKLINE_HEIGHT.toFixed(2)} ${SPARKLINE_WIDTH.toFixed(2)},0.00`)
})

test('a middle value lands proportionally between the extremes', () => {
  const points = sparklinePoints([0, 5, 10]).split(' ')
  expect(points[1]).toBe(`${(SPARKLINE_WIDTH / 2).toFixed(2)},${(SPARKLINE_HEIGHT / 2).toFixed(2)}`)
})

// The naive scale divides by the span, which is zero for a week in which nothing moved.
test('a flat series draws down the middle rather than dividing by zero', () => {
  const points = sparklinePoints([7, 7, 7]).split(' ')
  expect(points).toHaveLength(3)
  for (const point of points) expect(point.split(',')[1]).toBe((SPARKLINE_HEIGHT / 2).toFixed(2))
})

test('a single value is one point rather than a NaN', () => {
  expect(sparklinePoints([3])).toBe(`0.00,${(SPARKLINE_HEIGHT / 2).toFixed(2)}`)
})

test('a series that only falls still uses the whole height', () => {
  const points = sparklinePoints([10, 0]).split(' ')
  expect(points[0]).toBe('0.00,0.00')
  expect(points[1]).toBe(`${SPARKLINE_WIDTH.toFixed(2)},${SPARKLINE_HEIGHT.toFixed(2)}`)
})
