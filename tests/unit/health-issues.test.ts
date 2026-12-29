import { expect, test } from 'vitest'
import { healthIssues, type PeriodCounts, type SetupStatus } from '@/lib/stats'

const ready: SetupStatus = { awsConnected: true, identityVerified: true, failedIdentity: null, eventsConfirmed: true }
const counts = (sent: number, bounced = 0, complained = 0): PeriodCounts => ({ sent, delivered: sent - bounced - complained, opened: 0, clicked: 0, bounced, complained, failed: 0, contacts: 0 })

test('quiet before sending is set up and when everything is healthy', () => {
  expect(healthIssues({ ...ready, awsConnected: false, identityVerified: false }, counts(0), 30)).toEqual([])
  expect(healthIssues(ready, counts(1000, 10, 0), 30)).toEqual([])
})

test('flags domains, missing event tracking and high rates, critical first', () => {
  expect(healthIssues({ ...ready, identityVerified: false }, counts(0), 30).map((i) => i.title)).toEqual(['No verified sending domain'])
  expect(healthIssues({ ...ready, failedIdentity: 'acme.io' }, counts(0), 30)[0]).toMatchObject({ level: 'critical', title: 'acme.io failed verification' })
  expect(healthIssues({ ...ready, eventsConfirmed: false }, counts(0), 30)[0].title).toBe('Bounce and complaint tracking is off')
  const issues = healthIssues({ ...ready, eventsConfirmed: false }, counts(1000, 30, 2), 30)
  expect(issues.map((i) => [i.level, i.title])).toEqual([
    ['critical', 'Complaint rate is 0.20%'],
    ['warning', 'Bounce rate is 3.0%'],
    ['warning', 'Bounce and complaint tracking is off'],
  ])
  expect(healthIssues(ready, counts(1000, 60), 30)[0].level).toBe('critical')
})

test('a small sample never trips the rate checks', () => {
  expect(healthIssues(ready, counts(20, 5, 1), 30)).toEqual([])
})
