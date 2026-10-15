import { expect, test } from 'vitest'
import { ContactInputSchema } from '@/lib/contacts/contacts'

test('accepts a flat attribute object with valid keys', () => {
  const parsed = ContactInputSchema.parse({ email: 'A@X.io', attributes: { plan: 'pro', seats: 3, trial: false }, tags: ['vip'] })
  expect(parsed.email).toBe('A@X.io')
  expect(parsed.attributes).toEqual({ plan: 'pro', seats: 3, trial: false })
})

test('rejects nested values, bad keys and too many keys', () => {
  expect(ContactInputSchema.safeParse({ email: 'a@x.io', attributes: { nested: { a: 1 } } }).success).toBe(false)
  expect(ContactInputSchema.safeParse({ email: 'a@x.io', attributes: { '1bad': 'x' } }).success).toBe(false)
  expect(ContactInputSchema.safeParse({ email: 'a@x.io', attributes: { 'with-dash': 'x' } }).success).toBe(false)
  const many = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`k${i}`, 'v']))
  expect(ContactInputSchema.safeParse({ email: 'a@x.io', attributes: many }).success).toBe(false)
  expect(ContactInputSchema.safeParse({ email: 'not-an-email' }).success).toBe(false)
})

// The contacts dialog posts straight into this schema, so these bounds are what stops a
// hand-posted form writing a name or an address longer than the API and CSV import allow.
test('bounds the length of the fields a form can post', () => {
  expect(ContactInputSchema.safeParse({ email: 'a@x.io', firstName: 'o'.repeat(100) }).success).toBe(true)
  expect(ContactInputSchema.safeParse({ email: 'a@x.io', firstName: 'o'.repeat(101) }).success).toBe(false)
  expect(ContactInputSchema.safeParse({ email: 'a@x.io', lastName: 'o'.repeat(101) }).success).toBe(false)
  expect(ContactInputSchema.safeParse({ email: `${'o'.repeat(320)}@x.io` }).success).toBe(false)
})
