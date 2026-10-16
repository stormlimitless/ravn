import { expect, test } from 'vitest'
import {
  blankBlock,
  blankDesign,
  CampaignDesignSchema,
  DEFAULT_STYLES,
  designFromHtml,
  designFromLegacyBlocks,
  designHasContent,
  DESIGN_VERSION,
  layoutBlock,
  parseCampaignDesign,
  prebuiltLayout,
  renderDesign,
  safeHref,
  safeSrc,
  type CampaignDesign,
  type DesignBlock,
} from '@/lib/campaigns/design'
import { blocksToHtml, type Block } from '@/lib/campaigns/blocks'

function design(blocks: DesignBlock[], styles: Partial<CampaignDesign['styles']> = {}): CampaignDesign {
  return { ...blankDesign(blocks), styles: { ...structuredClone(DEFAULT_STYLES), ...styles } }
}

// ---------------------------------------------------------------- document shape

test('a freshly built document round-trips through the schema unchanged', () => {
  const doc = design([blankBlock('heading'), blankBlock('paragraph'), blankBlock('button'), blankBlock('divider'), blankBlock('spacer'), blankBlock('image'), blankBlock('logo'), blankBlock('social'), blankBlock('video'), blankBlock('code'), blankBlock('survey'), blankBlock('columns')])
  const reparsed = parseCampaignDesign(JSON.parse(JSON.stringify(doc)))
  expect(reparsed).toEqual(doc)
})

test('the schema accepts the shape Prisma hands back, and only that version', () => {
  const doc = design([blankBlock('heading')])
  expect(parseCampaignDesign({ ...doc, version: DESIGN_VERSION + 1 })).toBeNull()
  expect(parseCampaignDesign({ ...doc, version: 'one' })).toBeNull()
  expect(parseCampaignDesign(null)).toBeNull()
  expect(parseCampaignDesign('a string')).toBeNull()
  expect(parseCampaignDesign([doc])).toBeNull()
  expect(parseCampaignDesign(doc)?.blocks).toHaveLength(1)
})

test('a malformed document degrades field by field instead of throwing', () => {
  const parsed = CampaignDesignSchema.parse({
    version: DESIGN_VERSION,
    styles: { email: 'not an object', text: { p: { size: 'huge', color: 'red' } }, button: { radius: 9999 } },
    blocks: [
      { id: 'a', type: 'heading', html: '', text: 'Kept', level: 99 },
      { id: 'b', type: 'wormhole', text: 'dropped' },
      'not a block',
      null,
      { id: 'c', type: 'spacer', height: 100_000 },
    ],
  })
  expect(parsed.styles.email).toEqual(DEFAULT_STYLES.email)
  expect(parsed.styles.text.p.size).toBe(DEFAULT_STYLES.text.p.size)
  expect(parsed.styles.text.p.color).toBe(DEFAULT_STYLES.text.p.color)
  expect(parsed.styles.button.radius).toBe(32)
  expect(parsed.blocks.map((b) => b.id)).toEqual(['a', 'c'])
  expect(parsed.blocks[1]).toMatchObject({ type: 'spacer', height: 200 })
})

test('blocks missing an id are given one rather than colliding on empty string', () => {
  const parsed = CampaignDesignSchema.parse({ version: DESIGN_VERSION, styles: {}, blocks: [{ type: 'paragraph', html: '', text: 'one' }, { type: 'paragraph', html: '', text: 'two' }] })
  const [a, b] = parsed.blocks
  expect(a.id).not.toBe('')
  expect(a.id).not.toBe(b.id)
})

// ---------------------------------------------------------------- legacy migration

test('legacy blocks stored in the html marker migrate into a design document', () => {
  const legacy: Block[] = [
    { id: 'l1', type: 'heading', text: 'Autumn news', level: 1 },
    { id: 'l2', type: 'paragraph', text: 'Hello {{contact.firstName}}' },
    { id: 'l3', type: 'image', src: 'https://example.com/a.png', alt: 'A', href: 'https://example.com' },
    { id: 'l4', type: 'button', label: 'Shop', href: 'https://example.com/shop' },
    { id: 'l5', type: 'divider' },
    { id: 'l6', type: 'spacer', height: 40 },
  ]
  const migrated = designFromHtml(blocksToHtml(legacy))
  expect(migrated.version).toBe(DESIGN_VERSION)
  expect(migrated.blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'image', 'button', 'divider', 'spacer'])
  expect(migrated.blocks.map((b) => b.id)).toEqual(['l1', 'l2', 'l3', 'l4', 'l5', 'l6'])
  expect(migrated.blocks[0]).toMatchObject({ type: 'heading', html: '', text: 'Autumn news', level: 1 })
  expect(migrated.blocks[5]).toMatchObject({ type: 'spacer', height: 40 })
  // The migrated document still carries every word the old one rendered.
  const html = renderDesign(migrated)
  expect(html).toContain('Autumn news')
  expect(html).toContain('Hello {{contact.firstName}}')
  expect(html).toContain('https://example.com/shop')
  expect(parseCampaignDesign(JSON.parse(JSON.stringify(migrated)))).toEqual(migrated)
})

test('a hand-written campaign with no marker becomes one editable Code block, losing nothing', () => {
  const html = '<!doctype html>\n<html>\n  <body><h1>Hand written</h1><p>Body copy</p></body>\n</html>'
  const migrated = designFromHtml(html)
  expect(migrated.blocks).toHaveLength(1)
  expect(migrated.blocks[0]).toMatchObject({ type: 'code', html: '<h1>Hand written</h1><p>Body copy</p>' })
  expect(renderDesign(migrated)).toContain('<h1>Hand written</h1>')
})

test('an empty or absent html migrates to an empty document rather than a blank Code block', () => {
  expect(designFromHtml(null).blocks).toEqual([])
  expect(designFromHtml('   ').blocks).toEqual([])
  expect(designFromHtml(blocksToHtml([])).blocks).toEqual([])
  expect(designHasContent(designFromHtml(null))).toBe(false)
})

test('legacy heading levels outside 1-3 fall back to a sane level', () => {
  const migrated = designFromLegacyBlocks([{ id: 'x', type: 'heading', text: 'T', level: 9 as 1 }])
  expect(migrated.blocks[0]).toMatchObject({ level: 2 })
})

// ---------------------------------------------------------------- email-safe rendering

const SHELL = /<table role="presentation" class="container" width="600"/

test('every block type renders inside the shared 600px table shell with no flex, grid or script', () => {
  for (const type of ['heading', 'paragraph', 'button', 'divider', 'spacer', 'image', 'logo', 'social', 'video', 'survey', 'columns'] as const) {
    const html = renderDesign(design([blankBlock(type)]), { title: 'T', preheader: 'P' })
    expect(html.startsWith('<!doctype html>'), type).toBe(true)
    expect(html, type).toMatch(SHELL)
    expect(html, type).toContain('max-width:600px')
    expect(html, type).not.toMatch(/display:\s*flex/i)
    expect(html, type).not.toMatch(/display:\s*grid/i)
    expect(html, type).not.toMatch(/<script/i)
  }
})

test('text blocks render as real heading and paragraph tags carrying the style values', () => {
  const doc = design([
    { id: 'h', type: 'heading', html: '', text: 'Title', level: 3, align: 'center', color: '#112233' },
    { id: 'p', type: 'paragraph', html: '', text: 'Line one\nLine two', align: null, color: null },
  ])
  const html = renderDesign(doc)
  expect(html).toMatch(/<h3 class="t-h3" style="[^"]*text-align:center/)
  expect(html).toContain('color:#112233')
  expect(html).toContain('Line one<br />Line two')
})

test('the button is a bulletproof table with bgcolor, not a styled anchor', () => {
  const html = renderDesign(design([{ id: 'b', type: 'button', label: 'Shop now', href: 'https://example.com', align: 'center', fullWidth: false }]))
  expect(html).toContain('bgcolor="#007c89"')
  expect(html).toContain('>Shop now</a>')
  expect(html).toContain('href="https://example.com"')
})

test('an image with no source still renders a self-contained placeholder, never a broken src', () => {
  const html = renderDesign(design([blankBlock('image')]))
  expect(html).toMatch(/<img src="data:image\/svg\+xml,/)
})

test('image and logo blocks resolve content studio assets against the absolute base url', () => {
  const html = renderDesign(
    design([
      { id: 'i', type: 'image', assetId: 'asset1', src: '', alt: 'Shot', href: '', width: 600, height: 400, align: null, radius: 0 },
      { id: 'l', type: 'logo', assetId: 'logo1', src: '', alt: 'Acme', href: 'https://acme.test', width: 160, height: 60, align: 'center' },
    ]),
    { baseUrl: 'https://mail.example.com/' }
  )
  expect(html).toContain('src="https://mail.example.com/api/assets/asset1"')
  expect(html).toContain('src="https://mail.example.com/api/assets/logo1"')
})

test('a video block is a linked thumbnail, never an inline player', () => {
  const html = renderDesign(design([{ id: 'v', type: 'video', href: 'https://youtu.be/abc', title: 'Our story', thumbnailAssetId: null, thumbnailSrc: '', width: 600, align: null }]))
  expect(html).not.toMatch(/<video|<iframe/i)
  expect(html).toContain('<a href="https://youtu.be/abc">')
  expect(html).toContain('Our story')
})

test('a code block reaches the email verbatim — it is author-written email HTML', () => {
  const html = renderDesign(design([{ id: 'c', type: 'code', html: '<table><tr><td>Raw</td></tr></table>' }]))
  expect(html).toContain('<table><tr><td>Raw</td></tr></table>')
})

test('equal columns render through the ghost-table pattern Outlook needs', () => {
  const doc = design([
    {
      id: 'c',
      type: 'columns',
      ratio: 'equal',
      gap: 24,
      columns: [
        { blocks: [{ id: 'a', type: 'paragraph', html: '', text: 'Left', align: null, color: null }] },
        { blocks: [{ id: 'b', type: 'paragraph', html: '', text: 'Right', align: null, color: null }] },
      ],
    },
  ])
  const html = renderDesign(doc)
  expect(html).toContain('<!--[if mso]>')
  expect(html).toContain('<![endif]-->')
  expect(html).toMatch(/<div class="col" style="display:inline-block/)
  expect(html).toContain('Left')
  expect(html).toContain('Right')
  expect(html).not.toMatch(/display:\s*(flex|grid)/i)
})

test('an asymmetric two-column block renders as a stacking media object', () => {
  const html = renderDesign(design([prebuiltLayout('image-text')]))
  expect(html).toContain('class="stack"')
  expect(html).toContain('Image &amp; text')
})

test('blank layouts produce the requested number of columns', () => {
  for (const count of [2, 3, 4] as const) {
    const block = layoutBlock(count)
    expect(block.type).toBe('columns')
    expect(block.type === 'columns' && block.columns).toHaveLength(count)
  }
  expect(layoutBlock(1).type).toBe('paragraph')
})

// ---------------------------------------------------------------- sanitization

test('a hostile colour never reaches a style attribute', () => {
  const doc = CampaignDesignSchema.parse({
    version: DESIGN_VERSION,
    styles: {
      email: { background: 'red; } </style><script>alert(1)</script><style>{' },
      text: { h1: { color: 'url(javascript:alert(1))' }, p: { color: 'expression(alert(1))' } },
      button: { background: '#fff" onload="alert(1)' },
      divider: { color: 'rgb(255,0,0)' },
      link: { color: '#0000ff' },
    },
    blocks: [{ id: 'h', type: 'heading', html: '', text: 'Hi', level: 1 }, { id: 'd', type: 'divider' }, { id: 'b', type: 'button', label: 'Go', href: 'https://ok.test' }],
  })
  const html = renderDesign(doc)
  expect(html).not.toMatch(/<script/i)
  expect(html).not.toContain('javascript:')
  expect(html).not.toContain('expression(')
  expect(html).not.toContain('onload=')
  expect(html).not.toContain('rgb(255,0,0)')
  expect(doc.styles.email.background).toBe(DEFAULT_STYLES.email.background)
  expect(doc.styles.text.h1.color).toBe(DEFAULT_STYLES.text.h1.color)
  expect(doc.styles.button.background).toBe(DEFAULT_STYLES.button.background)
  expect(doc.styles.link.color).toBe('#0000ff')
})

test('a hostile font family is reduced to a quoted name plus our own fallbacks', () => {
  const doc = CampaignDesignSchema.parse({
    version: DESIGN_VERSION,
    styles: { text: { p: { font: "Comic'; } body { background: url(javascript:alert(1)) } p {" } } },
    blocks: [{ id: 'p', type: 'paragraph', html: '', text: 'Hi' }],
  })
  expect(doc.styles.text.p.font).toBe('Comic body background urljavascriptalert1 p')
  const html = renderDesign(doc)
  expect(html).not.toContain('javascript:')
  expect(html).not.toContain('url(')
  expect(html).toMatch(/font-family:'Comic body background urljavascriptalert1 p', Helvetica, Arial, sans-serif/)
})

test('numbers are clamped rather than trusted', () => {
  const doc = CampaignDesignSchema.parse({
    version: DESIGN_VERSION,
    styles: { text: { p: { size: 100000, lineHeight: -4, letterSpacing: 9e9 } }, email: { contentWidth: 10_000 } },
    blocks: [{ id: 's', type: 'spacer', height: -50 }],
  })
  expect(doc.styles.text.p.size).toBe(80)
  expect(doc.styles.text.p.lineHeight).toBe(0.8)
  expect(doc.styles.text.p.letterSpacing).toBe(20)
  expect(doc.styles.email.contentWidth).toBe(600)
  expect(doc.blocks[0]).toMatchObject({ height: 4 })
})

test('javascript and data link targets are dropped, merge tags and real schemes survive', () => {
  expect(safeHref('javascript:alert(1)')).toBe('')
  expect(safeHref('  JaVaScRiPt:alert(1)')).toBe('')
  expect(safeHref('data:text/html,<script>alert(1)</script>')).toBe('')
  expect(safeHref('vbscript:msgbox')).toBe('')
  expect(safeHref('https://example.com/x?a=1')).toBe('https://example.com/x?a=1')
  expect(safeHref('mailto:a@b.test')).toBe('mailto:a@b.test')
  expect(safeHref('{{unsubscribeUrl}}')).toBe('{{unsubscribeUrl}}')
  expect(safeHref(42)).toBe('')
  expect(safeSrc('data:image/png;base64,AAA')).toBe('data:image/png;base64,AAA')
  expect(safeSrc('data:text/html,<script>')).toBe('')
  expect(safeSrc('javascript:alert(1)')).toBe('')
})

test('a javascript href on a button never reaches the rendered email', () => {
  const doc = CampaignDesignSchema.parse({ version: DESIGN_VERSION, styles: {}, blocks: [{ id: 'b', type: 'button', label: '<img src=x onerror=alert(1)>', href: 'javascript:alert(1)' }] })
  const html = renderDesign(doc)
  expect(html).not.toContain('javascript:')
  // The label survives as text, not as a tag: the only `onerror` left is inside escaped entities.
  expect(html).not.toMatch(/<img[^>]*onerror/i)
  expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
})

test('text content is escaped, so a block value cannot open a tag', () => {
  const html = renderDesign(design([{ id: 'p', type: 'paragraph', html: '', text: '</p><script>alert(1)</script>', align: null, color: null }]))
  expect(html).not.toMatch(/<script/i)
  expect(html).toContain('&lt;script&gt;')
})

test('alt text and titles are attribute-escaped', () => {
  const html = renderDesign(design([{ id: 'i', type: 'image', assetId: null, src: 'https://x.test/a.png', alt: 'a" onerror="alert(1)', href: '', width: 600, height: 0, align: null, radius: 0 }]))
  expect(html).not.toContain('onerror="alert(1)"')
  expect(html).toContain('&quot; onerror=&quot;')
})

// ---------------------------------------------------------------- content detection

test('designHasContent ignores scaffolding but notices anything a recipient would see', () => {
  expect(designHasContent(blankDesign([blankBlock('spacer')]))).toBe(false)
  expect(designHasContent(blankDesign([{ id: 'p', type: 'paragraph', html: '', text: '  ', align: null, color: null }]))).toBe(false)
  expect(designHasContent(blankDesign([blankBlock('divider')]))).toBe(true)
  expect(designHasContent(blankDesign([blankBlock('heading')]))).toBe(true)
  expect(designHasContent(blankDesign([layoutBlock(2)]))).toBe(false)
  expect(designHasContent(blankDesign([prebuiltLayout('text-text')]))).toBe(true)
})

test('rich text renders as markup, and plain text is still escaped', () => {
  const doc = design([
    { id: 'a', type: 'paragraph', html: '<b>bold</b> <a href="https://x.test">link</a>', text: 'bold link', align: null, color: null },
    { id: 'b', type: 'paragraph', html: '', text: 'plain <not a tag>', align: null, color: null },
  ])
  const html = renderDesign(doc)
  expect(html).toContain('<b>bold</b> <a href="https://x.test">link</a>')
  expect(html).toContain('plain &lt;not a tag&gt;')
})

// The document is attacker-controlled input: it arrives as JSON from the browser and is re-rendered
// into an email, so the sanitizer has to run at parse time rather than being trusted on the way in.
test('a stored document cannot smuggle markup through the rich-text field', () => {
  const parsed = parseCampaignDesign({
    version: 1,
    blocks: [{ id: 'a', type: 'paragraph', text: '', html: '<script>alert(1)</script><a href="javascript:alert(1)">x</a><b>keep</b>' }],
  })
  const block = parsed?.blocks[0]
  expect(block && 'html' in block ? block.html : null).toBe('alert(1)x<b>keep</b>')
  expect(renderDesign(parsed!)).not.toContain('<script')
  expect(renderDesign(parsed!)).not.toContain('javascript:')
})

test('a layout gives its row a background, padding and a visibility class', () => {
  const doc = design([{ ...blankBlock('paragraph'), layout: { background: '#ff0000', paddingTop: 12, paddingBottom: 20, hiddenOn: 'mobile' } }])
  const html = renderDesign(doc)
  expect(html).toContain('background-color:#ff0000')
  expect(html).toMatch(/padding:12px \d+px 20px/)
  expect(html).toContain('class="hide-sm"')

  const desktop = renderDesign(design([{ ...blankBlock('paragraph'), layout: { background: null, paddingTop: 0, paddingBottom: 0, hiddenOn: 'desktop' } }]))
  expect(desktop).toContain('class="hide-lg"')
  // Both classes need rules, and hide-lg needs one outside the media query as well as inside it.
  expect(desktop).toContain('.hide-lg{display:none}')
  expect(desktop).toContain('.hide-sm{display:none!important}')
})

test('a block without a layout renders exactly as before', () => {
  const html = renderDesign(design([blankBlock('paragraph')]))
  expect(html).not.toContain('class="hide-')
  // The shell has its own bgcolor; what matters is that the block's own row carries none.
  expect(html).toMatch(/<tr><td align="left" style="padding:0px \d+px 0px;"/)
})

test('layout values are clamped and a hostile one is discarded, not fatal', () => {
  const parsed = parseCampaignDesign({
    version: 1,
    blocks: [
      { id: 'a', type: 'paragraph', text: 'x', layout: { background: 'red; drop table', paddingTop: 9999, paddingBottom: -5, hiddenOn: 'everywhere' } },
      { id: 'b', type: 'paragraph', text: 'y', layout: 'not an object' },
    ],
  })
  expect(parsed?.blocks).toHaveLength(2)
  const [a, b] = parsed!.blocks
  expect(a.layout).toEqual({ background: null, paddingTop: 200, paddingBottom: 0, hiddenOn: null })
  expect(b.layout).toBeUndefined()
})

test('control characters cannot smuggle a scheme into any href or src', () => {
  const TAB = String.fromCharCode(9)
  const NUL = String.fromCharCode(0)
  expect(safeHref('java' + TAB + 'script:alert(1)')).toBe('')
  expect(safeHref(NUL + 'javascript:alert(1)')).toBe('')
  expect(safeSrc('java' + TAB + 'script:alert(1)')).toBe('')
  expect(safeSrc('data' + TAB + ':text/html,x')).toBe('')
  // The characters are stripped, not merely detected, so what is stored is what was vetted.
  expect(safeHref('https://ok.test/' + TAB + 'a')).toBe('https://ok.test/a')
  expect(safeHref('{{unsubscribeUrl}}')).toBe('{{unsubscribeUrl}}')
})

test('copy carrying a list is wrapped in a div, since a list closes a paragraph', () => {
  const withList = renderDesign(design([{ id: 'p1', type: 'paragraph', text: '', html: '<ul><li>a</li><li>b</li></ul>', align: null, color: null }]))
  expect(withList).toMatch(/<div class="t-p" style="[^"]*"><ul><li>a<\/li><li>b<\/li><\/ul><\/div>/)
  const plain = renderDesign(design([{ id: 'p2', type: 'paragraph', text: '', html: '<b>just copy</b>', align: null, color: null }]))
  expect(plain).toMatch(/<p class="t-p" style="[^"]*"><b>just copy<\/b><\/p>/)
})

test('mobile overrides ship as an important media query, and nothing when unset', () => {
  const plain = renderDesign(design([blankBlock('paragraph')]))
  expect(plain).not.toContain('max-width:620px){.t-')

  const doc = design([blankBlock('paragraph')])
  doc.styles = { ...doc.styles, mobile: { ...doc.styles.mobile, p: { size: 14, lineHeight: 1.4 } } }
  const html = renderDesign(doc)
  // Inline styles beat a plain rule, so the override has to be !important to take effect.
  expect(html).toContain('.t-p{font-size:14px!important;line-height:20px!important}')
  expect(html).toMatch(/@media only screen and \(max-width:620px\)\{\.t-p\{/)
  // The desktop value is untouched.
  expect(html).toMatch(/<p class="t-p" style="[^"]*font-size:16px/)
})

test('a mobile override inherits the desktop line height when only the size is set', () => {
  const doc = design([blankBlock('heading')])
  doc.styles = { ...doc.styles, mobile: { ...doc.styles.mobile, h2: { size: 20, lineHeight: null } } }
  const html = renderDesign(doc)
  expect(html).toContain(`.t-h2{font-size:20px!important;line-height:${Math.round(20 * doc.styles.text.h2.lineHeight)}px!important}`)
})

test('divider thickness and style reach the email, dashes via a border', () => {
  const doc = design([blankBlock('divider')])
  doc.styles = { ...doc.styles, divider: { ...doc.styles.divider, thickness: 3, style: 'dashed' } }
  const html = renderDesign(doc)
  expect(html).toContain('border-top:3px dashed')
  // A solid rule stays a filled cell, which is the shape Outlook renders reliably.
  const solid = renderDesign(design([blankBlock('divider')]))
  expect(solid).toMatch(/height="1"[^>]*background-color:/)
})

test('button text size and padding are style, not hard-coded', () => {
  const doc = design([{ id: 'b1', type: 'button', label: 'Go', href: 'https://x.test', align: null, fullWidth: false }])
  doc.styles = { ...doc.styles, button: { ...doc.styles.button, fontSize: 20, paddingY: 8, paddingX: 40 } }
  const html = renderDesign(doc)
  expect(html).toContain('padding:8px 40px')
  expect(html).toContain('font-size:20px')
  expect(html).toContain('line-height:24px')
})
