import { prisma } from '@/lib/db/prisma'
import type { Db } from '@/lib/contacts/memberships'

export function effectiveRate(config: { sandbox: boolean; maxSendRate: number | null } | null): number {
  if (!config || config.sandbox || !config.maxSendRate) return 1
  return Math.max(1, config.maxSendRate * 0.8)
}

export function slotTimes(start: Date, count: number, rate: number): Date[] {
  return Array.from({ length: count }, (_, i) => new Date(start.getTime() + Math.round((i / rate) * 1000)))
}

// now() AT TIME ZONE 'UTC' yields a naive UTC timestamp, which is how Prisma stores DateTime.
export async function reserveSendSlots(organizationId: string, count: number, rate: number, db: Db = prisma): Promise<Date> {
  const seconds = count / rate
  const rows = await db.$queryRaw<Array<{ start: Date }>>`
    UPDATE "Organization"
    SET "sendSlotCursor" = GREATEST(COALESCE("sendSlotCursor", now() AT TIME ZONE 'UTC'), now() AT TIME ZONE 'UTC') + (${seconds}::float8 * interval '1 second')
    WHERE id = ${organizationId}
    RETURNING "sendSlotCursor" - (${seconds}::float8 * interval '1 second') AS start`
  if (rows.length === 0) throw new Error(`Organization ${organizationId} not found`)
  return rows[0].start
}
