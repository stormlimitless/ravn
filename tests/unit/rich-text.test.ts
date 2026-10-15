import { expect, test } from 'vitest'
import { hasMarkup, inlineToText, sanitizeInline } from '@/lib/campaigns/rich-text'

test('keeps the allowed inline tags and normalises their spellings', () => {
  expect(sanitizeInline('<b>bold</b> and <i>italic</i> and <u>under</u>')).toBe('<b>bold</b> and <i>italic</i> and <u>under</u>')
  expect(sanitizeInline('<strong>bold</strong> <em>it</em>')).toBe('<b>bold</b> <i>it</i>')
  expect(sanitizeInline('one<br>two<br />three')).toBe('one<br />two<br />three')
  expect(sanitizeInline('<ul><li>a</li><li>b</li></ul>')).toBe('<ul><li>a</li><li>b</li></ul>')
})

test('drops disallowed elements but keeps their text', () => {
  expect(sanitizeInline('<script>alert(1)</script>')).toBe('alert(1)')
  expect(sanitizeInline('<span style="color:red">red</span>')).toBe('red')
  expect(sanitizeInline('<img src=x onerror=alert(1)>caption')).toBe('caption')
  expect(sanitizeInline('<b onclick="steal()">text</b>')).toBe('<b>text</b>')
  // An event handler smuggled through an allowed tag's attributes is dropped with the attributes.
  expect(sanitizeInline('<a href="https://x.test" onmouseover="x()">go</a>')).toBe('<a href="https://x.test">go</a>')
})

test('links are held to the same scheme rules as every other href', () => {
  expect(sanitizeInline('<a href="javascript:alert(1)">x</a>')).toBe('x')
  expect(sanitizeInline('<a href="data:text/html,<script>">x</a>')).toBe('x')
  expect(sanitizeInline('<a href="https://ok.test/a?b=1&c=2">ok</a>')).toBe('<a href="https://ok.test/a?b=1&amp;c=2">ok</a>')
  expect(sanitizeInline('<a href="mailto:a@b.test">mail</a>')).toBe('<a href="mailto:a@b.test">mail</a>')
  // Merge tags are schemeless and must survive.
  expect(sanitizeInline('<a href="{{unsubscribeUrl}}">Unsubscribe</a>')).toBe('<a href="{{unsubscribeUrl}}">Unsubscribe</a>')
  expect(sanitizeInline('<a>no href</a>')).toBe('no href')
})

test('stray angle brackets and entities are escaped, never re-interpreted', () => {
  expect(sanitizeInline('5 < 6 and 7 > 2')).toBe('5 &lt; 6 and 7 &gt; 2')
  expect(sanitizeInline('a &amp; b')).toBe('a &amp; b')
  expect(sanitizeInline('a & b')).toBe('a &amp; b')
  // Double-encoding an entity must not let a tag back in.
  expect(sanitizeInline('&lt;script&gt;alert(1)&lt;/script&gt;')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;')
})

test('tags are balanced however badly they arrive', () => {
  expect(sanitizeInline('<b>unclosed')).toBe('<b>unclosed</b>')
  expect(sanitizeInline('stray</b>close')).toBe('strayclose')
  expect(sanitizeInline('<b><i>crossed</b></i>')).toBe('<b><i>crossed</i></b>')
})

test('markup with no words is treated as empty', () => {
  expect(sanitizeInline('<b></b>')).toBe('')
  expect(sanitizeInline('   ')).toBe('')
  expect(sanitizeInline('<br />')).toBe('')
  expect(sanitizeInline(null)).toBe('')
  expect(sanitizeInline(42)).toBe('')
})

test('hasMarkup distinguishes formatted text from plain', () => {
  expect(hasMarkup('plain words')).toBe(false)
  expect(hasMarkup('a &amp; b')).toBe(false)
  expect(hasMarkup('<b>bold</b>')).toBe(true)
  expect(hasMarkup('<a href="x">link</a>')).toBe(true)
})

test('inlineToText reads the markup back as plain text', () => {
  expect(inlineToText('<b>bold</b> and <a href="https://x.test">a link</a>')).toBe('bold and a link')
  expect(inlineToText('one<br />two')).toBe('one\ntwo')
  expect(inlineToText('<ul><li>a</li><li>b</li></ul>')).toBe('a\nb')
  expect(inlineToText('a &amp; b &lt;c&gt;')).toBe('a & b <c>')
})
