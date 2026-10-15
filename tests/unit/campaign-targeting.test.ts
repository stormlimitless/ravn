import { Prisma } from '@prisma/client'
import { expect, test } from 'vitest'
import {
  countTargetedAudience,
  DEFAULT_SETUP,
  excludedAudiencePage,
  exclusionLabel,
  normalizeSetup,
  readSetup,
  resolveTargeting,
  stripSetup,
  writeSetup,
  type CampaignSetup,
  type TargetingFilter,
} from '@/lib/campaigns/audience-targeting'
import type { Db } from '@/lib/contacts/memberships'
import type { Filter } from '@/lib/segments/schemas'

type Captured = { sql: string; values: unknown[] }

// countTargetedAudience and excludedAudiencePage are one SQL builder with a flipped exclusion
// clause, so a db that only records the statement is enough to pin down what each one asks for.
function recorder(rows: unknown[]): { db: Db; calls: Captured[] } {
  const calls: Captured[] = []
  const db = {
    $queryRaw: (query: Prisma.Sql) => {
      calls.push({ sql: query.sql, values: query.values })
      return Promise.resolve(rows)
    },
  }
  return { db: db as unknown as Db, calls }
}

const base: TargetingFilter = { organizationId: 'org1', listId: 'list1', tagFilter: null, segmentFilter: null, exclude: null }
const proOnly: Filter = { all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] }

test('with nothing excluded the exclusion clause is a constant', async () => {
  const { db, calls } = recorder([{ count: 7 }])
  expect(await countTargetedAudience(base, db)).toBe(7)
  expect(calls).toHaveLength(1)
  expect(calls[0].sql).toContain('AND TRUE')
  expect(calls[0].sql).not.toContain('NOT (c.tags')
  expect(calls[0].values).toContain('org1')
  expect(calls[0].values).toContain('list1')
})

test('an excluded tag is negated for recipients and taken straight for the removed set', async () => {
  const filter: TargetingFilter = { ...base, exclude: { kind: 'tag', tag: 'vip' } }
  const counted = recorder([{ count: 2 }])
  await countTargetedAudience(filter, counted.db)
  expect(counted.calls[0].sql).toContain('NOT (COALESCE(c.tags @> ARRAY[')
  expect(counted.calls[0].values).toContain('vip')

  const removed = recorder([{ id: 'c1' }, { id: 'c2' }])
  expect(await excludedAudiencePage(filter, { after: null, limit: 10 }, removed.db)).toEqual(['c1', 'c2'])
  const sql = removed.calls[0].sql
  expect(sql).toContain('COALESCE(c.tags @> ARRAY[')
  expect(sql).not.toContain('NOT (COALESCE')
  expect(removed.calls[0].values).toContain('vip')
})

test('an excluded segment compiles its filter into the same clause', async () => {
  const filter: TargetingFilter = { ...base, exclude: { kind: 'segment', filter: proOnly } }
  const counted = recorder([{ count: 1 }])
  await countTargetedAudience(filter, counted.db)
  // A condition on a missing attribute is NULL, and `NOT NULL` is NULL, so the negation has to go
  // through COALESCE or the exclusion would silently drop everyone it does not describe.
  expect(counted.calls[0].sql).toMatch(/AND NOT \(COALESCE\(\(\(jsonb_extract_path_text/)
  expect(counted.calls[0].sql).toContain(', FALSE)')
  expect(counted.calls[0].values).toContain('pro')

  const removed = recorder([])
  await excludedAudiencePage(filter, { after: 'c1', limit: 5 }, removed.db)
  expect(removed.calls[0].sql).toContain('jsonb_extract_path_text')
  expect(removed.calls[0].sql).not.toContain('NOT (COALESCE')
  expect(removed.calls[0].values).toContain('c1')
})

test('the include filters still apply alongside an exclusion', async () => {
  const { db, calls } = recorder([{ count: 0 }])
  await countTargetedAudience({ ...base, tagFilter: 'customer', segmentFilter: proOnly, exclude: { kind: 'tag', tag: 'vip' } }, db)
  expect(calls[0].values).toEqual(expect.arrayContaining(['org1', 'list1', 'customer', 'pro', 'vip']))
  expect(calls[0].sql).toContain('m.status = \'subscribed\'')
  expect(calls[0].sql).toContain('"Suppression"')
})

test('no exclusion means there is nothing to remove and no query to run', async () => {
  const { db, calls } = recorder([{ id: 'c1' }])
  expect(await excludedAudiencePage(base, { after: null, limit: 10 }, db)).toEqual([])
  expect(calls).toHaveLength(0)
})

test('resolveTargeting turns the stored setup into include and exclude filters', async () => {
  const segments: Record<string, { filter: unknown; organizationId: string }> = {
    inc: { filter: proOnly, organizationId: 'org1' },
    exc: { filter: { any: [{ kind: 'tag', op: 'has', value: 'churned' }] }, organizationId: 'org1' },
  }
  const asked: Array<[string, string]> = []
  const getSegment = async (organizationId: string, id: string) => {
    asked.push([organizationId, id])
    const found = segments[id]
    return found && found.organizationId === organizationId ? found : null
  }

  const filter = await resolveTargeting('org1', { listId: 'list1', tagFilter: 'customer', segmentId: 'inc' }, { ...DEFAULT_SETUP, excludeKind: 'segment', excludeValue: 'exc' }, { getSegment })
  expect(filter).toMatchObject({ organizationId: 'org1', listId: 'list1', tagFilter: 'customer', segmentFilter: proOnly })
  expect(filter.exclude).toEqual({ kind: 'segment', filter: { any: [{ kind: 'tag', op: 'has', value: 'churned', atLeast: undefined }] } })
  // Every segment lookup is scoped to the caller's organization.
  expect(asked.every(([org]) => org === 'org1')).toBe(true)

  const tagFiltered = await resolveTargeting('org1', { listId: 'list1', tagFilter: null, segmentId: null }, { ...DEFAULT_SETUP, excludeKind: 'tag', excludeValue: 'vip' }, { getSegment })
  expect(tagFiltered.exclude).toEqual({ kind: 'tag', tag: 'vip' })
  expect(tagFiltered.segmentFilter).toBeNull()

  // A segment that vanished (or belongs to another org) degrades to no exclusion rather than throwing.
  const missing = await resolveTargeting('org1', { listId: 'list1', tagFilter: null, segmentId: null }, { ...DEFAULT_SETUP, excludeKind: 'segment', excludeValue: 'gone' }, { getSegment })
  expect(missing.exclude).toBeNull()
})

const setup: CampaignSetup = { previewText: 'A quick look <inside>', excludeKind: 'tag', excludeValue: 'vip', personalizeTo: true, toMergeTag: '*|LNAME|*' }

test('the setup survives a round trip through the campaign html', () => {
  const html = writeSetup('<!doctype html>\n<html>\n  <body style="color:#111">\n    <p>Hi</p>\n  </body>\n</html>', setup)
  expect(readSetup(html)).toEqual(setup)
  expect(html).toContain('<p>Hi</p>')
  // Rendered as well as stored, so the preview text actually reaches an inbox, and escaped.
  expect(html).toContain('A quick look &lt;inside&gt;')
  expect(html.indexOf('ravn-setup')).toBeGreaterThan(html.indexOf('<body'))
})

test('rewriting replaces the marker and preheader instead of stacking them', () => {
  const once = writeSetup('<html><body><p>Hi</p></body></html>', setup)
  const twice = writeSetup(once, { ...setup, previewText: 'Second' })
  expect(twice.match(/ravn-setup/g)).toHaveLength(1)
  expect(twice.match(/<!--ravn-preheader-->/g)).toHaveLength(1)
  expect(twice).not.toContain('A quick look')
  expect(readSetup(twice).previewText).toBe('Second')
  expect(stripSetup(twice)).toBe('<html><body><p>Hi</p></body></html>')
})

test('html with no marker reads as the default setup', () => {
  expect(readSetup('<html><body>Hi</body></html>')).toEqual(DEFAULT_SETUP)
  expect(readSetup(null)).toEqual(DEFAULT_SETUP)
  expect(readSetup('<!--ravn-setup:bm90IGpzb24=-->')).toEqual(DEFAULT_SETUP)
})

test('an unknown or half-filled marker falls back field by field', () => {
  const html = writeSetup('<html><body>Hi</body></html>', { ...setup, toMergeTag: 'nonsense' as CampaignSetup['toMergeTag'], excludeKind: 'segments' as CampaignSetup['excludeKind'] })
  expect(readSetup(html).toMergeTag).toBe('*|FNAME|*')
  expect(readSetup(html).excludeKind).toBe('none')
})

test('an exclusion with nothing chosen is no exclusion', () => {
  expect(normalizeSetup({ ...setup, excludeValue: '  ' })).toMatchObject({ excludeKind: 'none', excludeValue: '' })
  expect(normalizeSetup({ ...setup, excludeKind: 'none', excludeValue: 'vip' })).toMatchObject({ excludeKind: 'none', excludeValue: '' })
  expect(normalizeSetup({ ...setup, previewText: '  padded  ' }).previewText).toBe('padded')
})

test('exclusionLabel names what was excluded', () => {
  expect(exclusionLabel(null)).toBeNull()
  expect(exclusionLabel({ kind: 'tag', tag: 'vip' })).toBe('tag vip')
  expect(exclusionLabel({ kind: 'segment', filter: proOnly }, 'Churned')).toBe('segment Churned')
})
