import { beforeEach, expect, test } from 'vitest'
import { resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { upsertContact } from '@/lib/contacts/contacts'
import { listTags } from '@/lib/contacts/tags'

let orgId: string

beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
  await upsertContact(orgId, { email: 'a@x.io', tags: ['vip', 'beta', 'news'], source: 'manual' })
  await upsertContact(orgId, { email: 'b@x.io', tags: ['vip', 'beta'], source: 'manual' })
  await upsertContact(orgId, { email: 'c@x.io', tags: ['vip'], source: 'manual' })
})

test('tags are counted and ordered by frequency, then name', async () => {
  expect(await listTags(orgId)).toEqual([
    { name: 'vip', count: 3 },
    { name: 'beta', count: 2 },
    { name: 'news', count: 1 },
  ])
})

// The contacts filter pill asks for a slice; an omitted limit has to keep meaning "all of them".
test('a limit cuts the rows, and no limit returns every tag', async () => {
  expect((await listTags(orgId, 2)).map((t) => t.name)).toEqual(['vip', 'beta'])
  expect((await listTags(orgId, 99)).map((t) => t.name)).toEqual(['vip', 'beta', 'news'])
  expect((await listTags(orgId, undefined)).map((t) => t.name)).toEqual(['vip', 'beta', 'news'])
})

test('tags are scoped to the organization', async () => {
  const other = (await createTestOrg({ slug: 'other', email: 'o@example.com' })).org.id
  await upsertContact(other, { email: 'd@x.io', tags: ['theirs'], source: 'manual' })
  expect((await listTags(other)).map((t) => t.name)).toEqual(['theirs'])
  expect((await listTags(orgId)).map((t) => t.name)).not.toContain('theirs')
})
