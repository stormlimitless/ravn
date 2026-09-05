import { expect, test } from 'vitest'
import { effectiveRate, slotTimes } from '@/lib/campaigns/pacing'

test('effectiveRate is 1 in sandbox, when unsynced, or below 1.25/s; otherwise 80% of the SES rate', () => {
  expect(effectiveRate(null)).toBe(1)
  expect(effectiveRate({ sandbox: true, maxSendRate: 14 })).toBe(1)
  expect(effectiveRate({ sandbox: false, maxSendRate: null })).toBe(1)
  expect(effectiveRate({ sandbox: false, maxSendRate: 1 })).toBe(1)
  expect(effectiveRate({ sandbox: false, maxSendRate: 14 })).toBeCloseTo(11.2)
})

test('slotTimes spreads messages evenly from the start', () => {
  const start = new Date('2026-09-05T10:00:00.000Z')
  const slots = slotTimes(start, 3, 2)
  expect(slots.map((d) => d.toISOString())).toEqual(['2026-09-05T10:00:00.000Z', '2026-09-05T10:00:00.500Z', '2026-09-05T10:00:01.000Z'])
  expect(slotTimes(start, 0, 2)).toEqual([])
})
