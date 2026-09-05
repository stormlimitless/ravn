import { expect, test } from 'vitest'
import { slugify } from '@/lib/contacts/lists'

test('lower-cases, replaces separators and trims hyphens', () => {
  expect(slugify('Weekly Newsletter')).toBe('weekly-newsletter')
  expect(slugify('  VIP / Customers (2026)  ')).toBe('vip-customers-2026')
  expect(slugify('Ålesund kunder')).toBe('lesund-kunder')
  expect(slugify('---')).toBe('')
})
