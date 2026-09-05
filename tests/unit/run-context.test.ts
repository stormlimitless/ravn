import { expect, test } from 'vitest'
import { runContext, stepSource } from '@/lib/automations/context'
import { verifyUnsubscribeToken } from '@/lib/campaigns/unsubscribe'

const contact = { id: 'c1', email: 'a@x.io', firstName: 'Ola', lastName: null, attributes: { plan: 'pro' }, tags: ['vip'] }
const event = { name: 'order.created', properties: { total: 42 }, occurredAt: new Date('2026-09-05T10:00:00Z') }

test('list-triggered runs get an unsubscribe url and headers keyed on the run', () => {
  const ctx = runContext(contact, { id: 'run1' }, { name: 'Welcome', triggerType: 'list_subscribed', triggerListId: 'l1' }, null, 'news@acme.io')
  expect(ctx.data.contact).toEqual({ plan: 'pro', email: 'a@x.io', firstName: 'Ola', lastName: null })
  expect(ctx.data.event).toBeNull()
  expect(ctx.data.automation).toEqual({ name: 'Welcome' })
  const url = ctx.data.unsubscribeUrl as string
  expect(url.startsWith('http://localhost:3000/u/')).toBe(true)
  expect(verifyUnsubscribeToken(url.split('/u/')[1])).toEqual({ contactId: 'c1', listId: 'l1', campaignId: 'run1' })
  expect(ctx.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
  expect(ctx.headers?.['List-Unsubscribe']).toContain('mailto:unsubscribe@acme.io')
})

test('event-triggered runs expose the event and carry no unsubscribe', () => {
  const ctx = runContext(contact, { id: 'run1' }, { name: 'Receipt', triggerType: 'event', triggerListId: null }, event, 'news@acme.io')
  expect(ctx.data.event).toEqual({ name: 'order.created', properties: { total: 42 }, occurredAt: '2026-09-05T10:00:00.000Z' })
  expect(ctx.data.unsubscribeUrl).toBeUndefined()
  expect(ctx.headers).toBeUndefined()
})

test('stepSource adds the footer only for list triggers', () => {
  const content = { subject: 's', html: '<p>hi</p>', text: 'hi' }
  expect(stepSource({ triggerType: 'event' }, content)).toEqual(content)
  const withFooter = stepSource({ triggerType: 'list_subscribed' }, content)
  expect(withFooter.html).toContain('{{unsubscribeUrl}}')
  expect(withFooter.text).toContain('{{unsubscribeUrl}}')
})
