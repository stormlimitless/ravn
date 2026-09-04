import { expect, test } from 'vitest'
import { csvField } from '@/lib/csv'

test('quotes a plain value unchanged apart from quoting', () => {
  expect(csvField('hello@example.com')).toBe('"hello@example.com"')
})

test('doubles an internal quote', () => {
  expect(csvField('say "hi"')).toBe('"say ""hi"""')
})

test('prefixes a formula-like value with a single quote', () => {
  expect(csvField('=1+1@x.io')).toBe('"\'=1+1@x.io"')
})
