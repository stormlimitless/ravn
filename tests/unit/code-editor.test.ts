import { expect, test } from 'vitest'
import { mergeTagPaths } from '@/components/code-editor'

test('merge tags cover every nested path but not array items', () => {
  expect(mergeTagPaths({ name: 'Ola', contact: { firstName: 'Ola', address: { city: 'Oslo' } }, items: [1, 2] })).toEqual(['name', 'contact', 'contact.firstName', 'contact.address', 'contact.address.city', 'items'])
})
