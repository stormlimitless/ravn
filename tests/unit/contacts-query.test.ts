import { expect, test } from 'vitest'
import { contactsHref, DEFAULT_QUERY, parseQuery, queryRecord } from '@/app/(dashboard)/contacts/query'

test('parse falls back to defaults for anything unrecognised', () => {
  expect(parseQuery({})).toEqual({ q: '', status: '', list: '', tag: '', sort: 'added', page: 1 })
  expect(parseQuery({ status: 'nonsense', sort: 'nonsense', page: '0' })).toMatchObject({ status: '', sort: 'added', page: 1 })
  expect(parseQuery({ page: 'abc' })).toMatchObject({ page: 1 })
  expect(parseQuery({ page: '4.7' })).toMatchObject({ page: 4 })
  expect(parseQuery({ status: 'bounced', sort: 'email_asc', page: '3' })).toMatchObject({ status: 'bounced', sort: 'email_asc', page: 3 })
})

test('parse takes the first value of a repeated param and trims the search', () => {
  expect(parseQuery({ q: ['  ola  ', 'ignored'] })).toMatchObject({ q: 'ola' })
  expect(parseQuery({ q: 'x'.repeat(300) }).q).toHaveLength(200)
})

test('the old ?search= param still resolves, with ?q= winning', () => {
  expect(parseQuery({ search: 'ola@example.com' })).toMatchObject({ q: 'ola@example.com' })
  expect(parseQuery({ q: 'new', search: 'old' })).toMatchObject({ q: 'new' })
})

test('href omits defaults and resets the page when a filter changes', () => {
  expect(contactsHref(DEFAULT_QUERY)).toBe('/contacts')
  expect(contactsHref(DEFAULT_QUERY, { sort: 'added' })).toBe('/contacts')
  expect(contactsHref({ ...DEFAULT_QUERY, page: 4 }, { status: 'active' })).toBe('/contacts?status=active')
  expect(contactsHref({ ...DEFAULT_QUERY, status: 'active', page: 4 }, { page: 2 })).toBe('/contacts?status=active&page=2')
  expect(contactsHref({ ...DEFAULT_QUERY, tag: 'vip & co' })).toBe('/contacts?tag=vip+%26+co')
})

test('queryRecord carries the filters but never the page', () => {
  expect(queryRecord({ ...DEFAULT_QUERY, q: 'ola', list: 'news', page: 3 })).toEqual({ q: 'ola', list: 'news' })
})
