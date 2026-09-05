import { expect, test } from 'vitest'
import { mappingFromForm } from '@/lib/contacts/csv-import'

test('builds a mapping from select and attribute fields', () => {
  const result = mappingFromForm([
    ['map:Email', 'email'],
    ['map:First', 'firstName'],
    ['map:Plan', 'attribute'],
    ['attr:Plan', 'plan'],
    ['map:Junk', 'skip'],
    ['attr:Junk', 'junk'],
    ['listId', 'abc'],
  ])
  expect(result).toEqual({ ok: true, mapping: { email: 'Email', firstName: 'First', attributes: { plan: 'Plan' } } })
})

test('requires exactly one email column and valid attribute keys', () => {
  expect(mappingFromForm([['map:A', 'firstName']])).toEqual({ ok: false, error: 'Choose exactly one email column.' })
  expect(mappingFromForm([['map:A', 'email'], ['map:B', 'email']])).toEqual({ ok: false, error: 'Choose exactly one email column.' })
  expect(mappingFromForm([['map:A', 'email'], ['map:B', 'attribute'], ['attr:B', '1bad']])).toMatchObject({ ok: false })
  expect(mappingFromForm([['map:A', 'email'], ['map:B', 'attribute'], ['attr:B', '']])).toMatchObject({ ok: false })
})

test('rejects two attribute columns sharing the same key', () => {
  const result = mappingFromForm([
    ['map:A', 'email'],
    ['map:B', 'attribute'],
    ['attr:B', 'plan'],
    ['map:C', 'attribute'],
    ['attr:C', 'plan'],
  ])
  expect(result).toEqual({ ok: false, error: 'Attribute key "plan" is used by more than one column.' })
})
