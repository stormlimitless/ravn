import { expect, test } from 'vitest'
import { addressIssue, describeAddressIssue } from '@/lib/contacts/address-quality'

test('role addresses, ignoring case and plus tags', () => {
  expect(addressIssue('noreply@acme.io')).toEqual({ kind: 'role' })
  expect(addressIssue('Postmaster@acme.io')).toEqual({ kind: 'role' })
  expect(addressIssue('abuse+reports@acme.io')).toEqual({ kind: 'role' })
  expect(addressIssue('info@acme.io')).toBeNull()
  expect(addressIssue('sales@acme.io')).toBeNull()
  expect(addressIssue('admin.kari@acme.io')).toBeNull()
})

test('disposable domains, including their subdomains', () => {
  expect(addressIssue('kari@mailinator.com')).toEqual({ kind: 'disposable' })
  expect(addressIssue('kari@YOPMAIL.com')).toEqual({ kind: 'disposable' })
  expect(addressIssue('kari@inbox.guerrillamail.com')).toEqual({ kind: 'disposable' })
  expect(addressIssue('kari@notmailinator.com')).toBeNull()
})

test('misspelled provider domains suggest the real one', () => {
  expect(addressIssue('kari@gmial.com')).toEqual({ kind: 'typo', suggestion: 'gmail.com' })
  expect(addressIssue('kari@hotmial.com')).toEqual({ kind: 'typo', suggestion: 'hotmail.com' })
  expect(addressIssue('kari@outlok.com')).toEqual({ kind: 'typo', suggestion: 'outlook.com' })
  expect(addressIssue('kari@iclod.com')).toEqual({ kind: 'typo', suggestion: 'icloud.com' })
  expect(addressIssue('kari@yahooo.com')).toEqual({ kind: 'typo', suggestion: 'yahoo.com' })
  for (const real of ['gmail.com', 'mail.com', 'gmx.com', 'ymail.com', 'hotmail.co.uk']) expect(addressIssue(`kari@${real}`)).toBeNull()
})

test('descriptions', () => {
  expect(describeAddressIssue({ kind: 'role' })).toBe('role address')
  expect(describeAddressIssue({ kind: 'disposable' })).toBe('disposable domain')
  expect(describeAddressIssue({ kind: 'typo', suggestion: 'gmail.com' })).toBe('misspelled domain (did you mean gmail.com?)')
})
