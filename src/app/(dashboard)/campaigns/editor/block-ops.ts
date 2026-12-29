import { newBlockId, type ColumnLeaf, type DesignBlock, type DesignBlockType } from '@/lib/campaigns/design'

/**
 * Pure list surgery for the canvas. Blocks live in one of two places — the top-level column of the
 * email, or a cell of a `columns` block — so every operation is addressed by a drop target rather
 * than a bare index.
 */

export type DropTarget = { kind: 'root'; index: number } | { kind: 'column'; columnsId: string; column: number; index: number }

/** Dividers and spacers are `<tr>`-shaped in the shared email catalog, so they stay top-level. */
export const COLUMN_SAFE_TYPES: DesignBlockType[] = ['heading', 'paragraph', 'button', 'image', 'logo', 'social', 'video', 'code', 'survey']

export function canDrop(target: DropTarget, type: DesignBlockType): boolean {
  return target.kind === 'root' || COLUMN_SAFE_TYPES.includes(type)
}

function clamp(index: number, max: number): number {
  return Math.min(Math.max(Math.trunc(index) || 0, 0), max)
}

function spliced<T>(list: T[], index: number, item: T): T[] {
  const next = [...list]
  next.splice(clamp(index, next.length), 0, item)
  return next
}

/** A copy with fresh ids all the way down, so duplicating never produces two blocks with one id. */
export function reindexed(block: DesignBlock): DesignBlock {
  if (block.type === 'columns') {
    return { ...block, id: newBlockId(), columns: block.columns.map((col) => ({ blocks: col.blocks.map((leaf) => ({ ...leaf, id: newBlockId() })) })) }
  }
  return { ...block, id: newBlockId() }
}

/** Only a top-level block is a row, so a layout cannot travel into a column with its block. */
function forTarget(block: DesignBlock, target: DropTarget): DesignBlock {
  return target.kind === 'column' && block.layout ? { ...block, layout: undefined } : block
}

export function insertBlock(blocks: DesignBlock[], block: DesignBlock, target: DropTarget): DesignBlock[] {
  if (!canDrop(target, block.type)) return blocks
  const moved = forTarget(block, target)
  if (target.kind === 'root') return spliced(blocks, target.index, moved)
  return blocks.map((b) =>
    b.id === target.columnsId && b.type === 'columns'
      ? { ...b, columns: b.columns.map((col, i) => (i === target.column ? { blocks: spliced(col.blocks, target.index, moved as ColumnLeaf) } : col)) }
      : b
  )
}

/** A section is several rows at once, and rows only live at the top level. */
export function insertBlocks(blocks: DesignBlock[], inserted: DesignBlock[], index: number): DesignBlock[] {
  const at = Math.max(0, Math.min(index, blocks.length))
  return [...blocks.slice(0, at), ...inserted, ...blocks.slice(at)]
}

export function removeBlock(blocks: DesignBlock[], id: string): DesignBlock[] {
  return blocks
    .filter((b) => b.id !== id)
    .map((b) => (b.type === 'columns' ? { ...b, columns: b.columns.map((col) => ({ blocks: col.blocks.filter((leaf) => leaf.id !== id) })) } : b))
}

export function findBlock(blocks: DesignBlock[], id: string): DesignBlock | null {
  for (const block of blocks) {
    if (block.id === id) return block
    if (block.type === 'columns') {
      const leaf = block.columns.flatMap((col) => col.blocks).find((b) => b.id === id)
      if (leaf) return leaf
    }
  }
  return null
}

function locate(blocks: DesignBlock[], id: string): DropTarget | null {
  const rootIndex = blocks.findIndex((b) => b.id === id)
  if (rootIndex !== -1) return { kind: 'root', index: rootIndex }
  for (const block of blocks) {
    if (block.type !== 'columns') continue
    for (const [column, col] of block.columns.entries()) {
      const index = col.blocks.findIndex((leaf) => leaf.id === id)
      if (index !== -1) return { kind: 'column', columnsId: block.id, column, index }
    }
  }
  return null
}

function sameContainer(a: DropTarget, b: DropTarget): boolean {
  if (a.kind === 'root' && b.kind === 'root') return true
  return a.kind === 'column' && b.kind === 'column' && a.columnsId === b.columnsId && a.column === b.column
}

export function updateBlock(blocks: DesignBlock[], id: string, patch: Partial<DesignBlock>): DesignBlock[] {
  return blocks.map((b) => {
    if (b.id === id) return { ...b, ...patch } as DesignBlock
    if (b.type !== 'columns') return b
    return { ...b, columns: b.columns.map((col) => ({ blocks: col.blocks.map((leaf) => (leaf.id === id ? ({ ...leaf, ...patch } as ColumnLeaf) : leaf)) })) }
  })
}

export function duplicateBlock(blocks: DesignBlock[], id: string): { blocks: DesignBlock[]; id: string } {
  const found = findBlock(blocks, id)
  const at = found && locate(blocks, id)
  if (!found || !at) return { blocks, id }
  const copy = reindexed(found)
  return { blocks: insertBlock(blocks, copy, { ...at, index: at.index + 1 }), id: copy.id }
}

/** Moving a block cannot drop it into a cell it is not allowed in; the move is simply refused. */
export function moveBlock(blocks: DesignBlock[], id: string, target: DropTarget): DesignBlock[] {
  const block = findBlock(blocks, id)
  const from = block && locate(blocks, id)
  if (!block || !from) return blocks
  if (!canDrop(target, block.type)) return blocks
  if (block.type === 'columns' && target.kind === 'column') return blocks
  // The target index was measured before removal, so a move down inside one container shifts by one.
  const index = sameContainer(from, target) && from.index < target.index ? target.index - 1 : target.index
  return insertBlock(removeBlock(blocks, id), block, { ...target, index })
}

/** The per-block toolbar's up/down arrows: a move by one slot inside the block's own container. */
export function nudgeBlock(blocks: DesignBlock[], id: string, delta: -1 | 1): DesignBlock[] {
  const at = locate(blocks, id)
  if (!at) return blocks
  const to = at.index + delta
  if (to < 0) return blocks
  return moveBlock(blocks, id, { ...at, index: delta > 0 ? to + 1 : to })
}

export function setColumnCount(block: Extract<DesignBlock, { type: 'columns' }>, count: number): Extract<DesignBlock, { type: 'columns' }> {
  const next = Math.min(4, Math.max(1, Math.trunc(count)))
  const columns = Array.from({ length: next }, (_, i) => block.columns[i] ?? { blocks: [] as ColumnLeaf[] })
  // Dropping a column would silently bin its contents; they move into the last surviving cell.
  const orphans = block.columns.slice(next).flatMap((col) => col.blocks)
  if (orphans.length > 0) columns[next - 1] = { blocks: [...columns[next - 1].blocks, ...orphans] }
  return { ...block, columns, ratio: next === 2 ? block.ratio : 'equal' }
}
