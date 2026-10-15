import { expect, test } from 'vitest'
import { blankBlock, layoutBlock, newBlockId, type ColumnLeaf, type DesignBlock } from '@/lib/campaigns/design'
import { canDrop, duplicateBlock, findBlock, insertBlock, moveBlock, nudgeBlock, removeBlock, setColumnCount, updateBlock } from '@/app/(dashboard)/campaigns/editor/block-ops'
import { designChecks } from '@/app/(dashboard)/campaigns/editor/checks'
import { blankDesign } from '@/lib/campaigns/design'

function para(id: string, text = id): ColumnLeaf {
  return { id, type: 'paragraph', text, html: '', align: null, color: null }
}

function columns(id: string, cells: ColumnLeaf[][]): DesignBlock {
  return { id, type: 'columns', ratio: 'equal', gap: 24, columns: cells.map((blocks) => ({ blocks })) }
}

const ids = (blocks: DesignBlock[]) => blocks.map((b) => b.id)

test('a block drops in at the requested index, top level', () => {
  const blocks = [para('a'), para('b')] as DesignBlock[]
  expect(ids(insertBlock(blocks, para('x'), { kind: 'root', index: 0 }))).toEqual(['x', 'a', 'b'])
  expect(ids(insertBlock(blocks, para('x'), { kind: 'root', index: 1 }))).toEqual(['a', 'x', 'b'])
  expect(ids(insertBlock(blocks, para('x'), { kind: 'root', index: 99 }))).toEqual(['a', 'b', 'x'])
})

test('dividers, spacers and nested columns are refused inside a column cell', () => {
  const target = { kind: 'column', columnsId: 'c', column: 0, index: 0 } as const
  expect(canDrop(target, 'paragraph')).toBe(true)
  expect(canDrop(target, 'divider')).toBe(false)
  expect(canDrop(target, 'spacer')).toBe(false)
  expect(canDrop(target, 'columns')).toBe(false)
  const blocks = [columns('c', [[], []])]
  expect(insertBlock(blocks, blankBlock('divider'), target)).toBe(blocks)
})

test('a block moves between column cells and back out to the top level', () => {
  const blocks = [columns('c', [[para('a')], [para('b')]]), para('tail')] as DesignBlock[]
  const intoSecond = moveBlock(blocks, 'a', { kind: 'column', columnsId: 'c', column: 1, index: 0 })
  const cols = findBlock(intoSecond, 'c')
  expect(cols?.type === 'columns' && cols.columns.map((col) => col.blocks.map((b) => b.id))).toEqual([[], ['a', 'b']])

  const outToRoot = moveBlock(intoSecond, 'a', { kind: 'root', index: 0 })
  expect(ids(outToRoot)).toEqual(['a', 'c', 'tail'])
})

test('moving a block down inside its own container accounts for its own removal', () => {
  const blocks = [para('a'), para('b'), para('c')] as DesignBlock[]
  // Dropping "a" in the gap after "b" (index 2) should land it between b and c, not after c.
  expect(ids(moveBlock(blocks, 'a', { kind: 'root', index: 2 }))).toEqual(['b', 'a', 'c'])
  expect(ids(moveBlock(blocks, 'c', { kind: 'root', index: 1 }))).toEqual(['a', 'c', 'b'])
  expect(ids(moveBlock(blocks, 'a', { kind: 'root', index: 0 }))).toEqual(['a', 'b', 'c'])
})

test('a columns block cannot be moved into a column cell', () => {
  const blocks = [columns('c', [[], []]), columns('d', [[], []])] as DesignBlock[]
  expect(moveBlock(blocks, 'd', { kind: 'column', columnsId: 'c', column: 0, index: 0 })).toBe(blocks)
})

test('the toolbar arrows move a block one slot inside its own container', () => {
  const blocks = [para('a'), para('b'), para('c')] as DesignBlock[]
  expect(ids(nudgeBlock(blocks, 'b', -1))).toEqual(['b', 'a', 'c'])
  expect(ids(nudgeBlock(blocks, 'b', 1))).toEqual(['a', 'c', 'b'])
  expect(ids(nudgeBlock(blocks, 'a', -1))).toEqual(['a', 'b', 'c'])
  expect(ids(nudgeBlock(blocks, 'c', 1))).toEqual(['a', 'b', 'c'])

  const nested = [columns('c', [[para('x'), para('y')], []])]
  const moved = nudgeBlock(nested, 'y', -1)
  const cols = findBlock(moved, 'c')
  expect(cols?.type === 'columns' && cols.columns[0].blocks.map((b) => b.id)).toEqual(['y', 'x'])
})

test('duplicating gives every copied block a fresh id, including nested ones', () => {
  const blocks = [columns('c', [[para('x')], [para('y')]])] as DesignBlock[]
  const { blocks: next, id } = duplicateBlock(blocks, 'c')
  expect(next).toHaveLength(2)
  expect(id).not.toBe('c')
  const all = next.flatMap((b) => (b.type === 'columns' ? [b.id, ...b.columns.flatMap((col) => col.blocks.map((l) => l.id))] : [b.id]))
  expect(new Set(all).size).toBe(all.length)
})

test('removing and patching reach blocks nested in columns', () => {
  const blocks = [columns('c', [[para('x'), para('y')], []]), para('tail')] as DesignBlock[]
  const removed = removeBlock(blocks, 'y')
  const cols = findBlock(removed, 'c')
  expect(cols?.type === 'columns' && cols.columns[0].blocks.map((b) => b.id)).toEqual(['x'])

  const patched = updateBlock(blocks, 'x', { text: 'changed' } as Partial<DesignBlock>)
  const leaf = findBlock(patched, 'x')
  expect(leaf?.type === 'paragraph' && leaf.text).toBe('changed')
  // The original array is untouched: the undo stack holds it.
  expect(findBlock(blocks, 'x')).toMatchObject({ text: 'x' })
})

test('reducing the column count moves orphaned content into the last cell rather than binning it', () => {
  const block = columns('c', [[para('a')], [para('b')], [para('c')]])
  if (block.type !== 'columns') throw new Error('unreachable')
  const reduced = setColumnCount(block, 2)
  expect(reduced.columns.map((col) => col.blocks.map((b) => b.id))).toEqual([['a'], ['b', 'c']])
  const grown = setColumnCount(block, 4)
  expect(grown.columns).toHaveLength(4)
})

test('ids are unique even when blocks are made in the same millisecond', () => {
  const made = Array.from({ length: 200 }, () => newBlockId())
  expect(new Set(made).size).toBe(200)
})

test('the optimize checks report the problems a design actually has', () => {
  const design = blankDesign([
    { id: 'i', type: 'image', assetId: null, src: '', alt: '', href: '', width: 600, height: 0, align: null, radius: 0 },
    { id: 'b', type: 'button', label: 'Go', href: '', align: null, fullWidth: false },
  ])
  const found = designChecks(design, '').map((c) => c.id)
  expect(found).toContain('alt')
  expect(found).toContain('placeholder')
  expect(found).toContain('links')
  expect(found).toContain('image-only')
  expect(found).toContain('plaintext')

  const clean = blankDesign([
    { id: 'h', type: 'heading', text: 'Hello', html: '', level: 1, align: null, color: null },
    { id: 'i', type: 'image', assetId: null, src: 'https://x.test/a.png', alt: 'A photo', href: '', width: 600, height: 0, align: null, radius: 0 },
  ])
  expect(designChecks(clean, 'Hello')).toEqual([])
})

test('an empty design is reported as empty, and a layout block drops in cleanly', () => {
  expect(designChecks(blankDesign([]), 'text').map((c) => c.id)).toEqual(['empty'])
  const withLayout = insertBlock([], layoutBlock(3), { kind: 'root', index: 0 })
  expect(withLayout).toHaveLength(1)
  expect(withLayout[0].type === 'columns' && withLayout[0].columns).toHaveLength(3)
})
