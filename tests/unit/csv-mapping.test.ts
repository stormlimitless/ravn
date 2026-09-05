import { expect, test } from 'vitest'
import { attributeKeyFor, guessMapping, mapRow } from '@/lib/contacts/csv-import'

test('guessMapping recognises common headers and falls back to the first column for email', () => {
  expect(guessMapping(['E-mail', 'First name', 'Surname', 'Tags', 'Plan'])).toEqual({ email: 'E-mail', firstName: 'First name', lastName: 'Surname', tags: 'Tags', attributes: {} })
  expect(guessMapping(['address', 'x'])).toMatchObject({ email: 'address' })
})

test('attributeKeyFor produces a valid attribute key', () => {
  expect(attributeKeyFor('Plan')).toBe('Plan')
  expect(attributeKeyFor('Signup date')).toBe('Signup_date')
  expect(attributeKeyFor('2nd choice')).toBe('a_2nd_choice')
  expect(attributeKeyFor('x'.repeat(80))).toHaveLength(64)
})

test('mapRow builds a contact input and reports bad rows', () => {
  const mapping = { email: 'Email', firstName: 'First', tags: 'Tags', attributes: { plan: 'Plan', city: 'City' } }
  const ok = mapRow({ Email: ' Ola@Example.com ', First: 'Ola', Tags: 'vip; beta,', Plan: 'pro', City: '' }, mapping)
  expect(ok).toEqual({ ok: true, input: { email: 'Ola@Example.com', firstName: 'Ola', lastName: undefined, attributes: { plan: 'pro' }, tags: ['vip', 'beta'], source: 'import' } })
  expect(mapRow({ Email: '', First: 'x' }, mapping)).toEqual({ ok: false, reason: 'missing email' })
  const bad = mapRow({ Email: 'not-an-email' }, mapping)
  expect(bad.ok).toBe(false)
  if (!bad.ok) expect(bad.reason).toMatch(/^email: /)
})
