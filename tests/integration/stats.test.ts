import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { getDashboard, getSetupStatus } from '@/lib/stats'

beforeEach(resetDatabase)

test('totals for a range next to the range before it, per UTC day', async () => {
  const { org } = await createTestOrg()
  const now = new Date('2026-09-04T12:00:00Z')
  const days = (n: number) => new Date(now.getTime() - n * 86_400_000)
  const mk = (state: 'sent' | 'delivered' | 'bounced' | 'complained' | 'failed' | 'queued', at: Date) =>
    testPrisma.message.create({ data: { organizationId: org.id, to: ['a@x.io'], from: 'a@acme.io', subject: 's', html: 'h', text: 't', state, createdAt: at } })
  const [opened] = await Promise.all([mk('delivered', days(1)), mk('bounced', days(2)), mk('sent', days(10)), mk('complained', days(20)), mk('failed', days(3)), mk('queued', days(0)), mk('delivered', days(40))])
  await testPrisma.messageEvent.createMany({
    data: [
      { messageId: opened.id, type: 'open', payload: {}, occurredAt: days(1) },
      { messageId: opened.id, type: 'click', payload: {}, occurredAt: days(1) },
      // A scanner's click is not a person's.
      { messageId: opened.id, type: 'click', payload: {}, occurredAt: days(1), automated: true },
    ],
  })
  await testPrisma.contact.create({ data: { organizationId: org.id, email: 'new@x.io', createdAt: days(2) } })

  const week = await getDashboard(org.id, 7, now)
  expect(week.current).toEqual({ sent: 2, delivered: 1, opened: 1, clicked: 1, bounced: 1, complained: 0, failed: 1, contacts: 1 })
  expect(week.previous).toMatchObject({ sent: 1, opened: 0, contacts: 0 })
  expect(week.perDay).toHaveLength(7)
  expect(week.perDay[6].day).toBe('2026-09-04')
  expect(week.perDay[5]).toEqual({ day: '2026-09-03', sent: 1, opened: 1, clicked: 1, bounced: 0, complained: 0 })

  expect(week.active).toBe(1)
  expect(week.growth.map((g) => g.total)).toEqual([0, 0, 0, 0, 1, 1, 1])
  expect(week.growth[4]).toEqual({ day: '2026-09-02', total: 1, added: 1 })

  const month = await getDashboard(org.id, 30, now)
  expect(month.current).toMatchObject({ sent: 4, complained: 1 })
  expect(month.previous.sent).toBe(1)
})

test('setup flags', async () => {
  const { org } = await createTestOrg()
  expect(await getSetupStatus(org.id)).toEqual({ awsConnected: false, identityVerified: false, failedIdentity: null, eventsConfirmed: false })
})
