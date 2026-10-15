import { expect, test } from 'vitest'
import { bucketKey, bucketKeys, bucketStart, defaultBucket, parseBucket, parseRange } from '@/app/(dashboard)/audience/buckets'

const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`)

test('ranges and buckets fall back to sane defaults', () => {
  expect(parseRange('90')).toBe(90)
  expect(parseRange('')).toBe(30)
  expect(parseRange('13')).toBe(30)
  expect(parseRange('365')).toBe(365)
  expect(defaultBucket(7)).toBe('day')
  expect(defaultBucket(90)).toBe('week')
  expect(defaultBucket(365)).toBe('month')
  // An unrecognised bucket follows the range rather than silently charting 365 daily columns.
  expect(parseBucket('nonsense', 365)).toBe('month')
  expect(parseBucket('day', 365)).toBe('day')
})

test('a bucket starts on its day, its Monday, or the first of its month', () => {
  // 2026-10-15 is a Thursday.
  expect(bucketStart(utc('2026-10-15'), 'day').toISOString()).toBe('2026-10-15T00:00:00.000Z')
  expect(bucketStart(utc('2026-10-15'), 'week').toISOString()).toBe('2026-10-12T00:00:00.000Z')
  expect(bucketStart(utc('2026-10-15'), 'month').toISOString()).toBe('2026-10-01T00:00:00.000Z')
  // Sunday belongs to the week that began six days earlier, not the one starting tomorrow.
  expect(bucketKey(utc('2026-10-18'), 'week')).toBe('2026-10-12')
  expect(bucketKey(utc('2026-10-19'), 'week')).toBe('2026-10-19')
  // Time of day never moves a bucket.
  expect(bucketKey(new Date('2026-10-15T23:59:59.999Z'), 'day')).toBe('2026-10-15')
})

test('keys cover the whole span, including empty periods', () => {
  expect(bucketKeys(utc('2026-10-13'), utc('2026-10-15'), 'day')).toEqual(['2026-10-13', '2026-10-14', '2026-10-15'])
  expect(bucketKeys(utc('2026-10-15'), utc('2026-10-15'), 'day')).toEqual(['2026-10-15'])
  expect(bucketKeys(utc('2026-09-28'), utc('2026-10-15'), 'week')).toEqual(['2026-09-28', '2026-10-05', '2026-10-12'])
  // Across a year boundary, and across a month the chart has no data for.
  expect(bucketKeys(utc('2025-11-20'), utc('2026-02-03'), 'month')).toEqual(['2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01'])
})

test('a 12-month range produces 12 or 13 month buckets, never 365', () => {
  const until = utc('2026-10-15')
  const since = new Date(until.getTime() - 364 * 86_400_000)
  const keys = bucketKeys(since, until, 'month')
  expect(keys.length).toBeGreaterThanOrEqual(12)
  expect(keys.length).toBeLessThanOrEqual(13)
  expect(keys.at(-1)).toBe('2026-10-01')
})
