import { expect, test } from 'vitest'
import { isAutomatedEngagement } from '@/lib/ses/automated'

const delivered = new Date('2026-09-04T10:00:03.000Z')
const at = (seconds: number) => new Date(delivered.getTime() + seconds * 1000)
const click = (seconds: number, userAgent?: string) => ({ type: 'click', occurredAt: at(seconds), payload: { click: { userAgent } } })
const open = (seconds: number, userAgent?: string) => ({ type: 'open', occurredAt: at(seconds), payload: { open: { userAgent } } })

test('a click seconds after delivery is a scanner, a later one is a person', () => {
  expect(isAutomatedEngagement(click(2, 'Mozilla/5.0'), delivered)).toBe(true)
  expect(isAutomatedEngagement(click(90, 'Mozilla/5.0'), delivered)).toBe(false)
  expect(isAutomatedEngagement(click(2, 'Mozilla/5.0'), null)).toBe(false)
})

test('scanner and library user agents are automated whenever they arrive', () => {
  expect(isAutomatedEngagement(click(3600, 'Mozilla/5.0 (compatible; Barracuda Sentinel)'), delivered)).toBe(true)
  expect(isAutomatedEngagement(click(3600, 'python-requests/2.31'), delivered)).toBe(true)
  expect(isAutomatedEngagement(open(3600, ''), delivered)).toBe(true)
})

test('opens by real mail clients count, however soon they come', () => {
  expect(isAutomatedEngagement(open(3600, 'Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)'), delivered)).toBe(false)
  expect(isAutomatedEngagement(open(3600, 'Mozilla/4.0 (compatible; ms-office; MSOffice 16)'), delivered)).toBe(false)
  expect(isAutomatedEngagement(open(1, 'Mozilla/5.0'), delivered)).toBe(false)
})

test('an Office link prefetch is automated on a click', () => {
  expect(isAutomatedEngagement(click(3600, 'Microsoft Office/16.0 (Windows NT 10.0; Microsoft Outlook 16.0)'), delivered)).toBe(true)
})

test('only opens and clicks are judged', () => {
  expect(isAutomatedEngagement({ type: 'delivery', occurredAt: delivered, payload: {} }, delivered)).toBe(false)
})
