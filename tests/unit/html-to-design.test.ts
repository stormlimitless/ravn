import { expect, test } from 'vitest'
import { CATALOG, getCatalogTemplate } from '@/lib/email/catalog'
import { designFromEmailHtml } from '@/lib/campaigns/html-to-design'
import { parseCampaignDesign, renderDesign } from '@/lib/campaigns/design'

test('a catalog template comes back as editable blocks, not one opaque blob', () => {
  const template = getCatalogTemplate('welcome-first-steps')!
  const design = designFromEmailHtml(template.html)!
  expect(design).not.toBeNull()
  const types = design.blocks.map((b) => b.type)
  expect(types).toContain('heading')
  expect(types).toContain('paragraph')
  expect(types).toContain('button')
  // The point of the exercise: not a single Code block holding the whole email.
  expect(types.filter((t) => t === 'code').length).toBeLessThan(design.blocks.length)
})

test('the text of the email survives the round trip', () => {
  const template = getCatalogTemplate('welcome-first-steps')!
  const design = designFromEmailHtml(template.html)!
  const rendered = renderDesign(design)
  expect(rendered).toContain('Glad you are here')
  expect(rendered).toContain('Set up your profile')
  // Merge tags are content, not markup, and must not be mangled.
  expect(rendered).toContain('{{contact.firstName}}')
})

test('every catalog template parses, and what it produces is a valid document', () => {
  const unreadable: string[] = []
  for (const template of CATALOG) {
    const design = designFromEmailHtml(template.html)
    if (!design) {
      unreadable.push(template.id)
      continue
    }
    // Anything handed to the editor has to survive the schema it is stored under.
    expect(parseCampaignDesign({ ...design, version: 1 }), template.id).not.toBeNull()
    expect(design.blocks.length, template.id).toBeGreaterThan(0)
  }
  expect(unreadable).toEqual([])
})

test('markup from somewhere else is refused rather than half-read', () => {
  expect(designFromEmailHtml('<html><body><p>hand written</p></body></html>')).toBeNull()
  expect(designFromEmailHtml('')).toBeNull()
  expect(designFromEmailHtml(null)).toBeNull()
})

test('a button keeps its label and destination', () => {
  const design = designFromEmailHtml(getCatalogTemplate('welcome-first-steps')!.html)!
  const button = design.blocks.find((b) => b.type === 'button')
  expect(button && 'label' in button ? button.label : null).toBe('Set up your profile')
  expect(button && 'href' in button ? button.href : null).toBe('{{cta.url}}')
})
