/**
 * Turns email HTML this app rendered back into editable blocks.
 *
 * Picking a template used to drop the whole email into one Code block, because `designFromHtml`
 * has no way to read arbitrary markup. It does not have to: the catalog, saved templates and sent
 * campaigns are all rendered by `lib/email/catalog/blocks.ts`, whose output has a known shape —
 * a 600px container table, one `<tr>` per row, and a small set of recognisable fragments inside.
 *
 * This reads exactly that shape and gives up gracefully: a row it cannot classify becomes a Code
 * block holding only that row, so an unusual template is still editable row by row rather than
 * collapsing into a single opaque blob.
 */

import { blankBlock, DEFAULT_STYLES, DESIGN_VERSION, newBlockId, safeHref, safeSrc, type CampaignDesign, type ColumnLeaf, type DesignBlock, type HeadingLevel } from './design'
import { inlineToText, sanitizeInline } from './rich-text'

type Element = { tag: string; attrs: string; inner: string }

const VOID_TAGS = new Set(['img', 'br', 'hr', 'meta', 'link'])

/** The elements directly inside `html`, in order, skipping text, comments and conditionals. */
function children(html: string): Element[] {
  const out: Element[] = []
  let i = 0
  while (i < html.length) {
    const lt = html.indexOf('<', i)
    if (lt === -1) break
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt)
      i = end === -1 ? html.length : end + 3
      continue
    }
    const open = /^<([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/.exec(html.slice(lt))
    if (!open) {
      i = lt + 1
      continue
    }
    const [match, rawTag, attrs] = open
    const tag = rawTag.toLowerCase()
    const contentStart = lt + match.length
    if (VOID_TAGS.has(tag) || attrs.trimEnd().endsWith('/')) {
      out.push({ tag, attrs, inner: '' })
      i = contentStart
      continue
    }
    const close = matchingClose(html, contentStart, tag)
    out.push({ tag, attrs, inner: html.slice(contentStart, close.start) })
    i = close.end
  }
  return out
}

/** Walks forward counting the same tag, so nested tables do not end their parent early. */
function matchingClose(html: string, from: number, tag: string): { start: number; end: number } {
  const pattern = new RegExp(`<(/?)${tag}\\b`, 'gi')
  pattern.lastIndex = from
  let depth = 1
  for (let m = pattern.exec(html); m !== null; m = pattern.exec(html)) {
    depth += m[1] === '/' ? -1 : 1
    if (depth === 0) {
      const end = html.indexOf('>', m.index)
      return { start: m.index, end: end === -1 ? html.length : end + 1 }
    }
  }
  return { start: html.length, end: html.length }
}

const attr = (attrs: string, name: string): string => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(attrs)
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : ''
}

const number = (value: string, fallback: number): number => {
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) ? n : fallback
}

const textOf = (html: string): string => inlineToText(html)

/** A `<table>` is a button, a divider, a spacer, or something we do not recognise. */
function fromTable(el: Element): DesignBlock | null {
  const link = /<a\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/a>/i.exec(el.inner)
  if (link && /display:\s*inline-block/i.test(link[1])) {
    const label = textOf(link[2]).slice(0, 200)
    return { ...blankBlock('button'), label: label || 'Click here', href: safeHref(attr(link[1], 'href')), align: null } as DesignBlock
  }
  const cell = /<td\b((?:"[^"]*"|'[^']*'|[^'">])*)>/i.exec(el.inner)
  const height = cell ? number(attr(cell[1], 'height'), 0) : 0
  if (height === 1) return { ...blankBlock('divider') } as DesignBlock
  if (height > 1) return { ...blankBlock('spacer'), height: Math.min(200, Math.max(4, height)) } as DesignBlock
  return null
}

function fromImage(el: Element, href = ''): DesignBlock {
  const src = safeSrc(attr(el.attrs, 'src'))
  return {
    ...blankBlock('image'),
    src,
    alt: attr(el.attrs, 'alt').slice(0, 400),
    href: safeHref(href),
    width: Math.min(600, Math.max(40, number(attr(el.attrs, 'width'), 600))),
  } as DesignBlock
}

/** One fragment of a row. `null` means "not something this app can edit visually". */
function fromElement(el: Element): DesignBlock | null {
  const heading = /^h([1-4])$/.exec(el.tag)
  if (heading) {
    const html = sanitizeInline(el.inner)
    return { ...blankBlock('heading'), level: Number(heading[1]) as HeadingLevel, html, text: textOf(el.inner) } as DesignBlock
  }
  if (el.tag === 'p') {
    const html = sanitizeInline(el.inner)
    if (!html) return null
    return { ...blankBlock('paragraph'), html, text: textOf(el.inner) } as DesignBlock
  }
  if (el.tag === 'img') return fromImage(el)
  if (el.tag === 'a') {
    const inner = children(el.inner)
    const image = inner.find((c) => c.tag === 'img')
    if (image) return fromImage(image, attr(el.attrs, 'href'))
    const label = textOf(el.inner).slice(0, 200)
    return label ? ({ ...blankBlock('button'), label, href: safeHref(attr(el.attrs, 'href')) } as DesignBlock) : null
  }
  if (el.tag === 'table') return fromTable(el)
  return null
}

/** `<div class="col">` siblings are the ghost-table columns the catalog emits. */
function fromColumns(cols: Element[]): DesignBlock {
  const columns = cols.slice(0, 4).map((col) => ({
    blocks: children(col.inner)
      .map(fromElement)
      .filter((b): b is DesignBlock => b !== null && b.type !== 'columns' && b.type !== 'divider' && b.type !== 'spacer') as ColumnLeaf[],
  }))
  return { id: newBlockId(), type: 'columns', ratio: 'equal', gap: 24, columns: columns.length > 0 ? columns : [{ blocks: [] }, { blocks: [] }] } as DesignBlock
}

function codeBlock(html: string): DesignBlock {
  return { ...blankBlock('code'), html: html.trim().slice(0, 500_000) } as DesignBlock
}

/** Everything inside one row's `<td>`, in order. */
function blocksFromCell(inner: string): DesignBlock[] {
  const els = children(inner)
  const cols = els.filter((e) => e.tag === 'div' && /\bcol\b/.test(attr(e.attrs, 'class')))
  if (cols.length > 1) return [fromColumns(cols)]

  const blocks: DesignBlock[] = []
  let unknown = ''
  const flush = () => {
    if (unknown.trim()) blocks.push(codeBlock(unknown))
    unknown = ''
  }
  for (const el of els) {
    const block = fromElement(el)
    if (block) {
      flush()
      blocks.push(block)
    } else {
      unknown += `<${el.tag}${el.attrs}>${el.inner}</${el.tag}>`
    }
  }
  flush()
  return blocks
}

/** The 600px container table the shell wraps every email in. */
function containerRows(html: string): Element[] | null {
  const open = /<table\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi
  for (let m = open.exec(html); m !== null; m = open.exec(html)) {
    if (!/\bcontainer\b/.test(attr(m[1], 'class'))) continue
    const start = m.index + m[0].length
    const inner = html.slice(start, matchingClose(html, start, 'table').start)
    const rows = children(inner).flatMap((el) => (el.tag === 'tbody' ? children(el.inner) : [el])).filter((el) => el.tag === 'tr')
    return rows.length > 0 ? rows : null
  }
  return null
}

/**
 * @returns the document, or `null` when the html is not something this app rendered — the caller
 * falls back to keeping it whole, which is what `designFromHtml` already does.
 */
export function designFromEmailHtml(html: string | null | undefined): CampaignDesign | null {
  if (!html) return null
  const rows = containerRows(html)
  if (!rows) return null
  const blocks = rows.flatMap((row) => {
    const cell = children(row.inner).find((el) => el.tag === 'td')
    return cell ? blocksFromCell(cell.inner) : []
  })
  return blocks.length > 0 ? { version: DESIGN_VERSION, styles: DEFAULT_STYLES, blocks } : null
}
