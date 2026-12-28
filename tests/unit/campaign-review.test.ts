import { expect, test } from 'vitest'
import { GMAIL_CLIP_BYTES, reviewContent } from '@/lib/campaigns/review'

const base = { subject: 'Our spring update', previewText: 'Three new things', html: '<html><body><p>Hello</p></body></html>', text: null, postalAddress: 'Acme AS, Oslo' }
const byId = (items: ReturnType<typeof reviewContent>) => Object.fromEntries(items.map((i) => [i.id, i]))

test('a tidy campaign passes every content check', () => {
  const items = reviewContent(base)
  expect(items.every((i) => i.status === 'pass')).toBe(true)
  expect(byId(items).unsubscribe.detail).toMatch(/ravn adds an unsubscribe footer/)
})

test('subject problems are flagged one at a time, worst first', () => {
  expect(byId(reviewContent({ ...base, subject: 'HUGE SALE TODAY ONLY' })).subject.title).toBe('Subject is mostly capitals')
  expect(byId(reviewContent({ ...base, subject: 'Hi {{contact.firstName}}, sale!!' })).subject.title).toBe('Subject has several exclamation marks')
  expect(byId(reviewContent({ ...base, subject: 'x'.repeat(61) })).subject.title).toBe('Subject is 61 characters')
  expect(byId(reviewContent({ ...base, subject: 'Hi {{CONTACT.FIRSTNAME}}' })).subject.status).toBe('pass')
})

test('missing preview text and postal address are warnings', () => {
  const items = byId(reviewContent({ ...base, previewText: ' ', postalAddress: null }))
  expect(items.preview.status).toBe('warn')
  expect(items.address.status).toBe('warn')
})

test('an email over the Gmail clipping limit is flagged with its size', () => {
  const html = `<p>${'a'.repeat(GMAIL_CLIP_BYTES)}</p>`
  expect(byId(reviewContent({ ...base, html })).size).toMatchObject({ status: 'warn', title: 'Email is 103 KB' })
})

test('links and images are checked, merge-tag links are left alone', () => {
  const html = '<a href="#">a</a><a href="">b</a><a href="https://example.com/x">c</a><a href="http://acme.io">d</a><a href="{{unsubscribeUrl}}">e</a><img src="x.png"><img src="y.png" alt="Logo">'
  const items = byId(reviewContent({ ...base, html }))
  expect(items['links-empty'].title).toBe('2 links go nowhere')
  expect(items['links-placeholder'].detail).toBe('https://example.com/x')
  expect(items['links-http'].title).toBe('1 link uses http://')
  expect(items.alt.title).toBe('1 image without alt text')
  expect(items.unsubscribe.detail).toMatch(/Your footer links/)
})
