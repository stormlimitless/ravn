import { expect, test } from 'vitest'
import { formErrorMessage } from '@/lib/form-errors'

test('maps known codes and falls back to the code itself', () => {
  expect(formErrorMessage(undefined)).toBeNull()
  expect(formErrorMessage('')).toBeNull()
  expect(formErrorMessage('invalid_email')).toBe('Enter a valid email address.')
  expect(formErrorMessage('something_unmapped')).toBe('something_unmapped')
})

// A URL like /contacts?error=__proto__ used to resolve to Object.prototype, which React then
// refused to render as a child, replacing the whole page with an error.
test('inherited object properties are not treated as messages', () => {
  for (const code of ['__proto__', 'toString', 'constructor', 'hasOwnProperty']) {
    expect(formErrorMessage(code)).toBe(code)
  }
})
