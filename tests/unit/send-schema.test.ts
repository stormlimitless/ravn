import { expect, test } from 'vitest'
import { SendInputSchema } from '@/lib/email/send'
import { addressMatchesIdentity } from '@/lib/email/addresses'

test('normalises single recipient to array and requires template or subject+html', () => {
  const ok = SendInputSchema.safeParse({ to: 'a@x.io', template: 'welcome', data: {} })
  expect(ok.success && ok.data.to).toEqual(['a@x.io'])
  expect(SendInputSchema.safeParse({ to: 'a@x.io' }).success).toBe(false)
  expect(SendInputSchema.safeParse({ to: 'a@x.io', subject: 's', html: 'h', template: 't' }).success).toBe(false)
  expect(SendInputSchema.safeParse({ to: 'a@x.io', subject: 's', html: 'h' }).success).toBe(true)
  expect(SendInputSchema.safeParse({ to: 'not-an-email', subject: 's', html: 'h' }).success).toBe(false)
})

test('empty cc array parses to an empty array', () => {
  const parsed = SendInputSchema.safeParse({ to: 'a@x.io', cc: [], subject: 's', html: 'h' })
  expect(parsed.success && parsed.data.cc).toEqual([])
})

test('limits total recipients to 50', () => {
  const to = Array.from({ length: 51 }, (_, i) => `u${i}@x.io`)
  expect(SendInputSchema.safeParse({ to, subject: 's', html: 'h' }).success).toBe(false)
})

test('addressMatchesIdentity', () => {
  expect(addressMatchesIdentity('a@acme.io', { type: 'domain', value: 'acme.io' })).toBe(true)
  expect(addressMatchesIdentity('a@mail.acme.io', { type: 'domain', value: 'acme.io' })).toBe(true)
  expect(addressMatchesIdentity('a@notacme.io', { type: 'domain', value: 'acme.io' })).toBe(false)
  expect(addressMatchesIdentity('a@acme.io', { type: 'email', value: 'A@acme.io' })).toBe(true)
  expect(addressMatchesIdentity('b@acme.io', { type: 'email', value: 'a@acme.io' })).toBe(false)
})
