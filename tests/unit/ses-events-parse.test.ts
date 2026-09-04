import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { parseSesEvent } from '@/lib/ses/events'

const fixture = (name: string) => readFileSync(new URL(`../fixtures/ses-events/${name}.json`, import.meta.url), 'utf8').replace('MESSAGE_ID', 'm123')

test('parses bounce', () => {
  const e = parseSesEvent(fixture('bounce-permanent'))!
  expect(e.type).toBe('bounce')
  expect(e.ravnMessageId).toBe('m123')
  expect(e.sesMessageId).toBe('0100018-ses-message-id')
  expect(e.bounceType).toBe('Permanent')
  expect(e.recipients).toEqual(['bounce@simulator.amazonses.com'])
  expect(e.occurredAt.toISOString()).toBe('2026-09-04T10:00:05.000Z')
})

test('parses every known type and maps names', () => {
  expect(parseSesEvent(fixture('delivery'))?.type).toBe('delivery')
  expect(parseSesEvent(fixture('complaint'))?.type).toBe('complaint')
  expect(parseSesEvent(fixture('open'))?.type).toBe('open')
  expect(parseSesEvent(fixture('click'))?.type).toBe('click')
  expect(parseSesEvent(fixture('send'))?.type).toBe('send')
  expect(parseSesEvent(fixture('reject'))?.type).toBe('reject')
  expect(parseSesEvent(fixture('click'))?.recipients).toEqual(['bounce@simulator.amazonses.com'])
})

test('returns null for unknown or malformed', () => {
  expect(parseSesEvent('{"eventType":"Subscription","mail":{"messageId":"x"}}')).toBeNull()
  expect(parseSesEvent('nope')).toBeNull()
  expect(parseSesEvent('{"eventType":"Delivery"}')).toBeNull()
})
