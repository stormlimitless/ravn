import { expect, test } from 'vitest'
import { AutomationInputSchema, StepsSchema, TriggerSchema, triggerOf } from '@/lib/automations/schemas'

const send = { type: 'send', subject: 'Hi', from: 'a@acme.io', html: '<p>hi</p>' }

test('steps: wait bounds and send content exclusivity', () => {
  expect(StepsSchema.safeParse([{ type: 'wait', seconds: 60 }, send]).success).toBe(true)
  expect(StepsSchema.safeParse([{ type: 'wait', seconds: 59 }]).success).toBe(false)
  expect(StepsSchema.safeParse([{ type: 'wait', seconds: 7_776_001 }]).success).toBe(false)
  expect(StepsSchema.safeParse([{ type: 'wait', seconds: 60.5 }]).success).toBe(false)
  expect(StepsSchema.safeParse([{ ...send, templateId: 't1' }]).success).toBe(false)
  expect(StepsSchema.safeParse([{ type: 'send', subject: 'Hi', from: 'a@acme.io' }]).success).toBe(false)
  expect(StepsSchema.safeParse([{ type: 'send', subject: 'Hi', from: 'a@acme.io', templateId: 't1' }]).success).toBe(true)
  expect(StepsSchema.safeParse([]).success).toBe(true)
  expect(StepsSchema.safeParse(Array.from({ length: 51 }, () => send)).success).toBe(false)
})

test('triggers and the automation input', () => {
  expect(TriggerSchema.safeParse({ type: 'event', name: 'order.created' }).success).toBe(true)
  expect(TriggerSchema.safeParse({ type: 'event', name: 'Bad Name' }).success).toBe(false)
  expect(TriggerSchema.safeParse({ type: 'list_subscribed', listId: 'l1' }).success).toBe(true)
  const parsed = AutomationInputSchema.parse({ name: 'Welcome', trigger: { type: 'list_subscribed', listId: 'l1' }, steps: [send] })
  expect(parsed.reentry).toBe('once')
  expect(triggerOf({ triggerType: 'event', triggerEvent: 'x.y', triggerListId: null })).toEqual({ type: 'event', name: 'x.y' })
  expect(triggerOf({ triggerType: 'list_subscribed', triggerEvent: null, triggerListId: 'l1' })).toEqual({ type: 'list_subscribed', listId: 'l1' })
})
