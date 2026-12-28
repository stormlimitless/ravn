import { expect, test } from 'vitest'
import { isAutomatedEngagement } from '@/lib/ses/automated'

const delivered = new Date('2026-09-04T10:00:03.000Z')
const click = (seconds: number, userAgent?: string) => ({ type: 'click', occurredAt: new Date(delivered.getTime() + seconds * 1000), payload: { click: { userAgent } } })

test('a click seconds after delivery is a scanner, a later one is a person', () => {
  expect(isAutomatedEngagement(click(2, 'Mozilla/5.0'), delivered)).toBe(true)
  expect(isAutomatedEngagement(click(90, 'Mozilla/5.0'), delivered)).toBe(false)
  expect(isAutomatedEngagement(click(2, 'Mozilla/5.0'), null)).toBe(false)
})

test('scanner and library user agents are automated whenever they arrive', () => {
  expect(isAutomatedEngagement(click(3600, 'Mozilla/5.0 (compatible; Barracuda Sentinel)'), delivered)).toBe(true)
  expect(isAutomatedEngagement(click(3600, 'python-requests/2.31'), delivered)).toBe(true)
  expect(isAutomatedEngagement(click(3600, ''), delivered)).toBe(true)
  // Gmail's image proxy fetches on behalf of a reader who opened the message.
  const open = { type: 'open', occurredAt: new Date(delivered.getTime() + 3600_000), payload: { open: { userAgent: 'Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)' } } }
  expect(isAutomatedEngagement(open, delivered)).toBe(false)
})

test('only opens and clicks are judged', () => {
  expect(isAutomatedEngagement({ type: 'delivery', occurredAt: delivered, payload: {} }, delivered)).toBe(false)
})
