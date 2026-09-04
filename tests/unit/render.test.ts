import { expect, test } from 'vitest'
import { htmlToPlainText, renderTemplate, TemplateRenderError } from '@/lib/email/render'

test('renders subject and html with escaping', () => {
  const out = renderTemplate({ subject: 'Hi {{name}}', html: '<p>{{name}} & {{{raw}}}</p>' }, { name: '<b>Ola</b>', raw: '<i>x</i>' })
  expect(out.subject).toBe('Hi <b>Ola</b>')
  expect(out.html).toBe('<p>&lt;b&gt;Ola&lt;/b&gt; & <i>x</i></p>')
  expect(out.warnings).toEqual([])
})

test('generates text from html when text is missing', () => {
  const out = renderTemplate({ subject: 's', html: '<h1>Order {{id}}</h1><p>Thanks<br>Team</p>' }, { id: 7 })
  expect(out.text).toContain('ORDER 7')
  expect(out.text).toContain('Thanks\nTeam')
})

test('uses provided text template', () => {
  const out = renderTemplate({ subject: 's', html: '<p>x</p>', text: 'Plain {{id}}' }, { id: 7 })
  expect(out.text).toBe('Plain 7')
})

test('warns about unresolved top-level variables', () => {
  const out = renderTemplate({ subject: '{{a}}', html: '{{b}} {{#if c}}{{d}}{{/if}} {{#each items}}{{name}}{{/each}}' }, { a: 1, items: [] })
  expect(out.warnings.sort()).toEqual(['Unresolved variable "b" in html', 'Unresolved variable "c" in html', 'Unresolved variable "d" in html'])
})

test('supports formatDate helper and blocks', () => {
  const out = renderTemplate({ subject: 's', html: '{{formatDate when "yyyy-MM-dd"}} {{#each items}}<li>{{this}}</li>{{/each}}' }, { when: '2026-09-04T10:00:00Z', items: ['a', 'b'] })
  expect(out.html).toBe('2026-09-04 <li>a</li><li>b</li>')
})

test('throws TemplateRenderError with field on syntax error', () => {
  expect(() => renderTemplate({ subject: 'ok', html: '{{#if x}}' }, {})).toThrow(TemplateRenderError)
  try {
    renderTemplate({ subject: '{{#if', html: 'x' }, {})
  } catch (e) {
    expect((e as TemplateRenderError).details.field).toBe('subject')
  }
})

test('does not expose prototype properties', () => {
  const out = renderTemplate({ subject: 's', html: '{{constructor.name}}' }, {})
  expect(out.html).toBe('')
})

test('htmlToPlainText strips tags', () => {
  expect(htmlToPlainText('<p>Hello <a href="https://x.io">link</a></p>')).toBe('Hello link [https://x.io]')
})
