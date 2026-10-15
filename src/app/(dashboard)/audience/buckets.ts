/**
 * Bucketing for the audience chart. Everything here is UTC, matching how the rest of the app keys
 * days (`lib/stats.ts`), and pure, so the zero-filling can be tested without a database.
 */

export const RANGES = [7, 30, 90, 365] as const
export type Range = (typeof RANGES)[number]

export const RANGE_LABELS: Record<Range, string> = {
  7: 'Last 7 days',
  30: 'Last 30 days',
  90: 'Last 90 days',
  365: 'Last 12 months',
}

export const BUCKETS = ['day', 'week', 'month'] as const
export type Bucket = (typeof BUCKETS)[number]

export const BUCKET_LABELS: Record<Bucket, string> = { day: 'Day', week: 'Week', month: 'Month' }

const DAY = 86_400_000

export const parseRange = (value: string): Range => (RANGES.includes(Number(value) as Range) ? (Number(value) as Range) : 30)

/** A year of daily columns is unreadable, so a long range starts on a coarser bucket. */
export const defaultBucket = (range: Range): Bucket => (range <= 30 ? 'day' : range <= 90 ? 'week' : 'month')

export const parseBucket = (value: string, range: Range): Bucket => (BUCKETS.includes(value as Bucket) ? (value as Bucket) : defaultBucket(range))

/** The UTC day, Monday-based week, or first of the month that `date` falls in. */
export function bucketStart(date: Date, bucket: Bucket): Date {
  const [y, m, d] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()]
  if (bucket === 'month') return new Date(Date.UTC(y, m, 1))
  const day = new Date(Date.UTC(y, m, d))
  if (bucket === 'day') return day
  // getUTCDay is 0 for Sunday, which belongs to the week that started six days earlier.
  const weekday = (day.getUTCDay() + 6) % 7
  return new Date(day.getTime() - weekday * DAY)
}

export const bucketKey = (date: Date, bucket: Bucket): string => bucketStart(date, bucket).toISOString().slice(0, 10)

/**
 * Every bucket from the one containing `since` through the one containing `until`, so a period
 * with no signups still renders a column rather than collapsing the axis.
 */
export function bucketKeys(since: Date, until: Date, bucket: Bucket): string[] {
  const keys: string[] = []
  let cursor = bucketStart(since, bucket)
  const last = bucketStart(until, bucket)
  while (cursor.getTime() <= last.getTime()) {
    keys.push(cursor.toISOString().slice(0, 10))
    cursor =
      bucket === 'month'
        ? new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1))
        : new Date(cursor.getTime() + (bucket === 'week' ? 7 : 1) * DAY)
  }
  return keys
}
