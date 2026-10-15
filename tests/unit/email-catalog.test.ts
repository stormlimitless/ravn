import { expect, test } from 'vitest'
import {
  CATALOG,
  CATALOG_CATEGORIES,
  CATALOG_FORMATS,
  CATALOG_TEMPLATE_TYPES,
  brandThemeOverrides,
  countByCategory,
  filterCatalog,
  getCatalogTemplate,
  renderCatalogHtml,
} from '@/lib/email/catalog'
import { pageSaved, type SavedTemplate } from '@/lib/email/catalog/saved'
import { slugify } from '@/lib/contacts/lists'
import { renderTemplate } from '@/lib/email/render'
import { SLUG_PATTERN } from '@/lib/email/templates'

test('the catalog ships at least twelve templates with unique, sluggable identities', () => {
  expect(CATALOG.length).toBeGreaterThanOrEqual(12)
  expect(new Set(CATALOG.map((c) => c.id)).size).toBe(CATALOG.length)
  expect(new Set(CATALOG.map((c) => c.name)).size).toBe(CATALOG.length)
  for (const entry of CATALOG) {
    expect(SLUG_PATTERN.test(entry.id), entry.id).toBe(true)
    expect(SLUG_PATTERN.test(slugify(entry.name)), entry.name).toBe(true)
  }
})

test('every entry carries valid metadata and non-empty content', () => {
  for (const entry of CATALOG) {
    expect(CATALOG_CATEGORIES, entry.id).toContain(entry.category)
    expect(CATALOG_FORMATS, entry.id).toContain(entry.format)
    expect(CATALOG_TEMPLATE_TYPES, entry.id).toContain(entry.templateType)
    expect(entry.subject.trim(), entry.id).not.toBe('')
    expect(entry.preheader.trim(), entry.id).not.toBe('')
    expect(entry.html.length, entry.id).toBeGreaterThan(500)
    expect(entry.text.trim().length, entry.id).toBeGreaterThan(50)
    expect(entry.sampleData, entry.id).toBeTypeOf('object')
  }
})

test('the templates the brief named by hand are all present', () => {
  const names = CATALOG.map((c) => c.name)
  for (const name of ['New seasonal drop', 'The lookbook', 'Flash sale', 'Social proof & reviews', 'Cross-category merchandising', 'Product spotlight', 'Post-purchase tips']) {
    expect(names).toContain(name)
  }
})

// A stock template that ships without an unsubscribe link is a compliance bug, not a style choice.
test('every template carries the unsubscribe placeholder in both HTML and text', () => {
  for (const entry of CATALOG) {
    expect(entry.html, entry.id).toContain('{{unsubscribeUrl}}')
    expect(entry.text, entry.id).toContain('{{unsubscribeUrl}}')
  }
})

test('every template is email-client-safe table HTML with a preheader', () => {
  for (const entry of CATALOG) {
    expect(entry.html.startsWith('<!doctype html>'), entry.id).toBe(true)
    expect(entry.html, entry.id).toContain(entry.preheader)
    expect(entry.html, entry.id).toContain('max-width:600px')
    expect(entry.html, entry.id).toContain('cellpadding="0" cellspacing="0"')
    expect(entry.html, entry.id).toContain('role="presentation"')
    // No layout that Outlook cannot do, no CSS it cannot fetch.
    expect(entry.html, entry.id).not.toMatch(/background-image/)
    expect(entry.html, entry.id).not.toMatch(/display:\s*(flex|grid)/)
    expect(entry.html, entry.id).not.toMatch(/<link[^>]+stylesheet/)
    expect(entry.html, entry.id).not.toMatch(/<script/i)
    // Every <img> states its own width, so a blocked image still holds its space.
    for (const tag of entry.html.match(/<img[^>]*>/g) ?? []) expect(tag, entry.id).toMatch(/width="\d+"/)
  }
})

test('every template renders against its own sample data with no unresolved variables', () => {
  for (const entry of CATALOG) {
    const result = renderTemplate({ subject: entry.subject, html: entry.html, text: entry.text }, entry.sampleData)
    expect(result.warnings, entry.id).toEqual([])
    expect(result.subject, entry.id).not.toContain('{{')
    expect(result.html, entry.id).not.toContain('{{')
    expect(result.text, entry.id).not.toContain('{{')
  }
})

test('getCatalogTemplate looks up by id and nothing else', () => {
  expect(getCatalogTemplate('flash-sale')?.name).toBe('Flash sale')
  expect(getCatalogTemplate('Flash sale')).toBeNull()
  expect(getCatalogTemplate('')).toBeNull()
})

test('filterCatalog narrows by category, format, type and search', () => {
  const seasonal = filterCatalog({ category: 'seasonal' })
  expect(seasonal.length).toBeGreaterThan(0)
  expect(seasonal.every((c) => c.category === 'seasonal')).toBe(true)

  expect(filterCatalog({ q: 'lookbook' }).map((c) => c.id)).toEqual(['the-lookbook'])
  // Search covers the subject and preheader, not just the name.
  expect(filterCatalog({ q: 'unsubscribe-only-nonsense' })).toEqual([])
  expect(filterCatalog({ q: '  FLASH  ' }).map((c) => c.id)).toContain('flash-sale')

  const basic = filterCatalog({ templateType: 'basic' })
  expect(basic.length).toBeGreaterThan(0)
  expect(basic.every((c) => c.templateType === 'basic')).toBe(true)
  expect(filterCatalog({ format: 'email' }).length).toBe(CATALOG.length)
  expect(filterCatalog({ category: 'seasonal', templateType: 'basic' })).toEqual([])
})

test('sorting leaves the recommended order alone and alphabetises on request', () => {
  expect(filterCatalog().map((c) => c.id)).toEqual(CATALOG.map((c) => c.id))
  const asc = filterCatalog({ sort: 'name-asc' }).map((c) => c.name)
  expect(asc).toEqual([...asc].sort((a, b) => a.localeCompare(b)))
  expect(filterCatalog({ sort: 'name-desc' }).map((c) => c.name)).toEqual([...asc].reverse())
})

test('countByCategory accounts for every template', () => {
  const counts = countByCategory()
  expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(CATALOG.length)
  for (const category of CATALOG_CATEGORIES) expect(counts[category], category).toBeGreaterThan(0)
})

test('renderCatalogHtml substitutes brand colours and fonts into the same template', () => {
  const plain = renderCatalogHtml('product-spotlight', null)!
  const branded = renderCatalogHtml('product-spotlight', { accent: '#ff0066', accentText: '#ffffff', headingFont: "'Gotham', Helvetica, Arial, sans-serif" })!
  expect(plain).toBe(CATALOG.find((c) => c.id === 'product-spotlight')!.html)
  expect(branded).toContain('#ff0066')
  expect(branded).toContain("'Gotham'")
  expect(branded).toContain('{{unsubscribeUrl}}')
  expect(renderCatalogHtml('does-not-exist', null)).toBeNull()
})

test('brandThemeOverrides reads a usable kit and refuses an unusable one', () => {
  const kit = brandThemeOverrides({
    colors: ['#123456', 'not-a-colour'],
    fonts: [{ name: 'Gotham', category: 'heading' }, { name: 'Tiempos', category: 'body' }],
    buttonStyles: [],
  })
  expect(kit).toMatchObject({ accent: '#123456', accentText: '#ffffff', headingFont: "'Gotham', Helvetica, Arial, sans-serif", bodyFont: "'Tiempos', Helvetica, Arial, sans-serif" })

  // A button style wins over the palette, and brings its own text colour and radius.
  expect(brandThemeOverrides({ colors: ['#123456'], fonts: [], buttonStyles: [{ backgroundColor: '#ffee00', textColor: '#111111', borderRadius: 999 }] })).toMatchObject({
    accent: '#ffee00',
    accentText: '#111111',
    radius: 32,
  })
  // Light accents get dark label text rather than unreadable white.
  expect(brandThemeOverrides({ colors: ['#ffffff'], fonts: [], buttonStyles: [] })?.accentText).toBe('#1a1a1a')
})

test('brandThemeOverrides never crashes on a missing or malformed kit', () => {
  expect(brandThemeOverrides(null)).toBeNull()
  expect(brandThemeOverrides(undefined)).toBeNull()
  expect(brandThemeOverrides({ colors: [], fonts: [], buttonStyles: [] })).toBeNull()
  expect(brandThemeOverrides({ colors: ['rebeccapurple'], fonts: 'nonsense', buttonStyles: 42 })).toBeNull()
  // A hostile font name is reduced to letters, digits, spaces and hyphens before it reaches a
  // style attribute — no quotes, semicolons or tags survive.
  expect(brandThemeOverrides({ colors: [], fonts: [{ name: 'Gotham; }</style>', category: 'heading' }], buttonStyles: [null] })).toEqual({
    headingFont: "'Gotham style', Helvetica, Arial, sans-serif",
    bodyFont: "'Gotham style', Helvetica, Arial, sans-serif",
  })
})

function saved(name: string, days: number): SavedTemplate {
  return { id: name, slug: name, name, updatedAt: new Date(2026, 0, days), currentVersion: { version: 1, subject: `Subject for ${name}`, html: '<p>hi</p>' } }
}

test('pageSaved searches, sorts and pages the org list', () => {
  const all = [saved('alpha', 3), saved('beta', 1), saved('gamma', 2)]
  expect(pageSaved(all, { q: '', sort: 'newest', page: 1, per: 10 }).items.map((t) => t.name)).toEqual(['alpha', 'gamma', 'beta'])
  expect(pageSaved(all, { q: '', sort: 'oldest', page: 1, per: 10 }).items.map((t) => t.name)).toEqual(['beta', 'gamma', 'alpha'])
  expect(pageSaved(all, { q: '', sort: 'name-desc', page: 1, per: 10 }).items.map((t) => t.name)).toEqual(['gamma', 'beta', 'alpha'])

  const many = Array.from({ length: 12 }, (_, i) => saved(`t${String(i).padStart(2, '0')}`, i + 1))
  const page2 = pageSaved(many, { q: '', sort: 'name-asc', page: 2, per: 10 })
  expect(page2).toMatchObject({ total: 12, pages: 2, page: 2 })
  expect(page2.items.map((t) => t.name)).toEqual(['t10', 't11'])

  // Searching matches the name, the slug and the subject.
  expect(pageSaved(all, { q: 'BET', sort: 'newest', page: 1, per: 10 }).items.map((t) => t.name)).toEqual(['beta'])
  expect(pageSaved(all, { q: 'Subject for gamma', sort: 'newest', page: 1, per: 10 }).total).toBe(1)

  // A page beyond the end clamps instead of rendering an empty list.
  expect(pageSaved(all, { q: '', sort: 'newest', page: 9, per: 10 })).toMatchObject({ page: 1, pages: 1 })
  expect(pageSaved([], { q: '', sort: 'newest', page: 1, per: 10 })).toMatchObject({ total: 0, pages: 1, items: [] })
})
