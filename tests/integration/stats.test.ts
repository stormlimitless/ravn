import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { getOverviewStats } from '@/lib/stats'

beforeEach(resetDatabase)

test('counts by window and setup flags', async () => {
  const { org } = await createTestOrg()
  const now = new Date('2026-09-04T12:00:00Z')
  const days = (n: number) => new Date(now.getTime() - n * 86_400_000)
  const mk = (state: 'sent' | 'delivered' | 'bounced' | 'complained' | 'failed' | 'queued', at: Date) =>
    testPrisma.message.create({ data: { organizationId: org.id, to: ['a@x.io'], from: 'a@acme.io', subject: 's', html: 'h', text: 't', state, createdAt: at } })
  await Promise.all([mk('delivered', days(1)), mk('bounced', days(2)), mk('sent', days(10)), mk('complained', days(20)), mk('failed', days(3)), mk('queued', days(0)), mk('delivered', days(40))])
  const stats = await getOverviewStats(org.id, now)
  expect(stats.last7).toEqual({ sent: 2, delivered: 1, bounced: 1, complained: 0, failed: 1 })
  expect(stats.last30).toEqual({ sent: 4, delivered: 1, bounced: 1, complained: 1, failed: 1 })
  expect(stats.perDay).toHaveLength(14)
  expect(stats.perDay[13].day).toBe('2026-09-04')
  expect(stats.perDay[12]).toEqual({ day: '2026-09-03', sent: 1, bounced: 0, complained: 0 })
  expect(stats.setup).toEqual({ awsConnected: false, identityVerified: false, eventsConfirmed: false })
})
