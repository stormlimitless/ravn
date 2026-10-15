export type HeadingBlock = { id: string; type: 'heading'; text: string; level: 1 | 2 | 3 }
export type ParagraphBlock = { id: string; type: 'paragraph'; text: string }
export type ImageBlock = { id: string; type: 'image'; src: string; alt: string; href: string }
export type ButtonBlock = { id: string; type: 'button'; label: string; href: string }
export type DividerBlock = { id: string; type: 'divider' }
export type SpacerBlock = { id: string; type: 'spacer'; height: number }
export type Block = HeadingBlock | ParagraphBlock | ImageBlock | ButtonBlock | DividerBlock | SpacerBlock
export type BlockType = Block['type']

export const BLOCK_LABELS: Record<BlockType, string> = {
  heading: 'Heading',
  paragraph: 'Paragraph',
  image: 'Image',
  button: 'Button',
  divider: 'Divider',
  spacer: 'Spacer',
}

let counter = 0
function nextId(): string {
  counter += 1
  return `b${Date.now().toString(36)}${counter}`
}

export function blankBlock(type: BlockType): Block {
  const id = nextId()
  switch (type) {
    case 'heading':
      return { id, type: 'heading', text: 'Heading', level: 2 }
    case 'paragraph':
      return { id, type: 'paragraph', text: 'Write something here.' }
    case 'image':
      return { id, type: 'image', src: '', alt: '', href: '' }
    case 'button':
      return { id, type: 'button', label: 'Click here', href: '' }
    case 'divider':
      return { id, type: 'divider' }
    case 'spacer':
      return { id, type: 'spacer', height: 24 }
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/"/g, '&quot;')
}

function renderBlock(block: Block): string {
  switch (block.type) {
    case 'heading': {
      const size = { 1: '28px', 2: '22px', 3: '18px' }[block.level]
      return `<h${block.level} style="margin:0 0 16px;font-size:${size};">${escapeHtml(block.text).replace(/\n/g, '<br>')}</h${block.level}>`
    }
    case 'paragraph':
      return `<p style="margin:0 0 16px;">${escapeHtml(block.text).replace(/\n/g, '<br>')}</p>`
    case 'image': {
      const img = `<img src="${escapeAttr(block.src)}" alt="${escapeAttr(block.alt)}" style="max-width:100%;display:block;margin:0 0 16px;" />`
      return block.href ? `<a href="${escapeAttr(block.href)}">${img}</a>` : img
    }
    case 'button':
      return `<p style="margin:0 0 16px;"><a href="${escapeAttr(block.href)}" style="display:inline-block;padding:10px 20px;background:#111;color:#fff;text-decoration:none;border-radius:4px;">${escapeHtml(block.label)}</a></p>`
    case 'divider':
      return `<hr style="border:none;border-top:1px solid #ddd;margin:16px 0;" />`
    case 'spacer':
      return `<div style="height:${block.height}px;line-height:${block.height}px;">&nbsp;</div>`
  }
}

function toBase64(s: string): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(s, 'utf-8').toString('base64')
  return btoa(unescape(encodeURIComponent(s)))
}

function fromBase64(b: string): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(b, 'base64').toString('utf-8')
  return decodeURIComponent(escape(atob(b)))
}

const MARKER_RE = /<!--ravn-blocks:([A-Za-z0-9+/=]+)-->/

// Blocks only exist as editor state — there is no DB column for them (see campaign-editor.tsx).
// Embedding the block JSON as a base64 HTML comment inside <body> lets a saved campaign's `html`
// string carry its own editable structure forward with zero schema change: it round-trips through
// the same plain-string field "Write HTML" mode already uses, and is invisible to any email client.
export function blocksToHtml(blocks: Block[]): string {
  const marker = `<!--ravn-blocks:${toBase64(JSON.stringify(blocks))}-->`
  const body = blocks.map(renderBlock).join('\n    ')
  return `<!doctype html>\n<html>\n  <body style="font-family: sans-serif; color: #111;">\n    ${marker}\n    ${body}\n  </body>\n</html>`
}

export function parseBlocksFromHtml(html: string): Block[] | null {
  const match = html.match(MARKER_RE)
  if (!match) return null
  try {
    const parsed = JSON.parse(fromBase64(match[1]))
    return Array.isArray(parsed) ? (parsed as Block[]) : null
  } catch {
    return null
  }
}
