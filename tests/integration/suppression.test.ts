import { beforeEach, expect, test } from 'vitest'
import { resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { addSuppression, findSuppressed, listSuppressions, removeSuppression } from '@/lib/email/suppression'

beforeEach(resetDatabase)

test('add, find, list, remove', async () => {
  const { org } = await createTestOrg()
  await addSuppression(org.id, 'Bounce@Example.com', 'hardBounce', 'm1')
  await addSuppression(org.id, 'bounce@example.com', 'manual')
  expect(await findSuppressed(org.id, ['BOUNCE@example.com', 'ok@example.com'])).toEqual(['bounce@example.com'])
  const list = await listSuppressions(org.id, {})
  expect(list.items).toHaveLength(1)
  expect(list.items[0].reason).toBe('hardBounce')
  expect(await removeSuppression(org.id, 'bounce@example.com')).toBe(true)
  expect(await removeSuppression(org.id, 'bounce@example.com')).toBe(false)
  expect(await findSuppressed(org.id, ['bounce@example.com'])).toEqual([])
})

test('is scoped per organization and paginates', async () => {
  const { org } = await createTestOrg()
  const other = await createTestOrg({ slug: 'other', email: 'o@example.com' })
  for (let i = 0; i < 5; i++) await addSuppression(org.id, `u${i}@example.com`, 'manual')
  await addSuppression(other.org.id, 'u0@example.com', 'complaint')
  const page1 = await listSuppressions(org.id, { limit: 2 })
  expect(page1.items).toHaveLength(2)
  const page2 = await listSuppressions(org.id, { limit: 2, cursor: page1.nextCursor! })
  expect(page2.items[0].id).not.toBe(page1.items[0].id)
  expect(await findSuppressed(other.org.id, ['u1@example.com'])).toEqual([])
})

test('a cursor belonging to another organization returns an empty page', async () => {
  const { org } = await createTestOrg()
  const other = await createTestOrg({ slug: 'other2', email: 'o2@example.com' })
  await addSuppression(org.id, 'u0@example.com', 'manual')
  await addSuppression(other.org.id, 'u1@example.com', 'manual')
  const foreignRow = (await listSuppressions(other.org.id, {})).items[0]
  const page = await listSuppressions(org.id, { cursor: foreignRow.id })
  expect(page).toEqual({ items: [], nextCursor: null })
})

test('search filters by substring', async () => {
  const { org } = await createTestOrg()
  await addSuppression(org.id, 'alice@example.com', 'manual')
  await addSuppression(org.id, 'bob@example.com', 'manual')
  const page = await listSuppressions(org.id, { search: 'ali' })
  expect(page.items.map((s) => s.email)).toEqual(['alice@example.com'])
})
