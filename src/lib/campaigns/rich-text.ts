/**
 * Inline markup for text blocks in the visual builder.
 *
 * The canvas edits text with `contentEditable`, so whatever the browser produces — and whatever a
 * hostile client posts — arrives here as a string that is about to be emailed. Nothing is trusted:
 * this rebuilds the markup from scratch, keeping only an allow-list of tags with no attributes
 * except a vetted `href`, escaping everything else, and balancing what it keeps. An element that is
 * not on the list is dropped while its text is preserved, so pasting from a word processor degrades
 * to plain text instead of smuggling markup into the inbox.
 */

import { safeHref } from './design-urls'

const MAX_LENGTH = 20_000

/** Mapped to their shorter equivalents on the way in, so the output has one spelling of each. */
const ALIASES: Record<string, string> = { strong: 'b', em: 'i', ins: 'u' }

const INLINE = new Set(['b', 'i', 'u', 'a'])
const LIST = new Set(['ul', 'ol', 'li'])
const VOID = new Set(['br'])

/**
 * A block's markup is interpolated inside the `<p>` or `<h2>` the renderer writes, and a `<p>`
 * inside a `<p>` closes it — the rest of the text would escape the styling. Browsers emit a
 * container on Enter (Chromium a `<div>`, others a `<p>`), so those become the line break the
 * author meant instead.
 */
const BREAKS = new Set(['p', 'div'])

const ALLOWED = new Set([...INLINE, ...LIST, ...VOID, ...BREAKS])

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, '&quot;')
}

/** Only `href`, only on `a`, and only after `safeHref` has had its say. */
function hrefOf(attrs: string): string | null {
  const match = /(?:^|\s)href\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(attrs)
  if (!match) return null
  const raw = match[2] ?? match[3] ?? match[4] ?? ''
  const href = safeHref(decodeEntities(raw))
  return href ? href : null
}

function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
}

const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g

/**
 * @returns sanitized markup, or '' when the input holds no text at all — callers treat that as
 * "no rich text here" and fall back to the block's plain `text`.
 */
export function sanitizeInline(value: unknown): string {
  if (typeof value !== 'string' || value === '') return ''
  const input = value.slice(0, MAX_LENGTH)
  const open: string[] = []
  let out = ''
  let last = 0

  const text = (chunk: string) => {
    if (chunk) out += escapeHtml(decodeEntities(chunk))
  }

  for (let m = TAG.exec(input); m !== null; m = TAG.exec(input)) {
    text(input.slice(last, m.index))
    last = m.index + m[0].length
    const closing = m[1] === '/'
    const name = ALIASES[m[2].toLowerCase()] ?? m[2].toLowerCase()
    if (!ALLOWED.has(name)) continue

    if (VOID.has(name)) {
      if (!closing) out += '<br />'
      continue
    }
    if (BREAKS.has(name)) {
      // Opening one starts a line; the first one is already on a line, and two in a row is one.
      if (!closing && out !== '' && !out.endsWith('<br />')) out += '<br />'
      continue
    }
    if (closing) {
      // Unbalanced closers are dropped rather than closing something they did not open.
      const at = open.lastIndexOf(name)
      if (at === -1) continue
      for (let i = open.length - 1; i >= at; i--) out += `</${open[i]}>`
      open.splice(at)
      continue
    }
    if (name === 'a') {
      const href = hrefOf(m[3])
      if (!href) continue
      out += `<a href="${escapeAttr(href)}">`
    } else {
      out += `<${name}>`
    }
    open.push(name)
  }
  text(input.slice(last))
  for (let i = open.length - 1; i >= 0; i--) out += `</${open[i]}>`

  out = out.replace(/(?:<br \/>)+$/, '')
  // Markup with no words in it is not worth storing and would render as an empty block.
  return out.replace(/<[^>]*>/g, '').trim() === '' ? '' : out
}

/** Plain text as inline markup, so a block written before inline editing opens cleanly. */
export function textToInline(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, '<br />')
}

/** True when a document's stored markup carries formatting a plain-text field could not hold. */
export const hasMarkup = (html: string): boolean => /<(a|b|i|u|br|ul|ol|li)\b/i.test(html)

/** The plain-text reading of sanitized markup, for the text/plain alternative and for previews. */
export function inlineToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|li|ul|ol)>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
