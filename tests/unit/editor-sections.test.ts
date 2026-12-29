import { expect, test } from 'vitest'
import { CampaignDesignSchema, renderDesign, withBlocks } from '@/lib/campaigns/design'
import { insertBlocks } from '@/app/(dashboard)/campaigns/editor/block-ops'
import { matches } from '@/app/(dashboard)/campaigns/editor/inserter'
import { SECTIONS } from '@/app/(dashboard)/campaigns/editor/sections'

test('every section is a valid document that renders, with fresh ids each time', () => {
  for (const section of SECTIONS) {
    const blocks = section.make()
    const parsed = CampaignDesignSchema.parse(withBlocks(blocks))
    expect(parsed.blocks).toHaveLength(blocks.length)
    expect(renderDesign(parsed)).toContain('</html>')
    expect(section.make()[0].id).not.toBe(blocks[0].id)
  }
})

test('the footer section carries its own unsubscribe link, so no second footer is added', () => {
  const footer = SECTIONS.find((s) => s.id === 'footer')!
  expect(renderDesign(withBlocks(footer.make()))).toContain('{{unsubscribeUrl}}')
})

test('insertBlocks places a section at an index, clamped to the document', () => {
  const doc = [{ id: 'a', type: 'divider' as const }, { id: 'b', type: 'divider' as const }]
  const added = [{ id: 'x', type: 'divider' as const }, { id: 'y', type: 'divider' as const }]
  expect(insertBlocks(doc, added, 1).map((b) => b.id)).toEqual(['a', 'x', 'y', 'b'])
  expect(insertBlocks(doc, added, 99).map((b) => b.id)).toEqual(['a', 'b', 'x', 'y'])
})

test('search matches any field, case-insensitively', () => {
  expect(matches('HERO', 'Hero', 'Big headline')).toBe(true)
  expect(matches('quote', 'Testimonial', 'A customer quote')).toBe(true)
  expect(matches('', 'Anything')).toBe(true)
  expect(matches('zzz', 'Hero')).toBe(false)
})
