import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { MemoryQueue } from '@/lib/queue/memory'
import { createImport, importFilePath, previewCsv, runImport, startImport } from '@/lib/contacts/csv-import'
import { handleContactsImport } from '@/worker/handlers/contacts-import'

let dir: string
let f: Awaited<ReturnType<typeof createCampaignFixture>>
const csv = ['email,First name,Plan,tags', 'a@x.io,Ola,pro,"vip;beta"', 'not-an-email,Bad,free,', 'B@X.io,Kari,,', ',Empty,,', 'a@x.io,Ola2,team,'].join('\n')

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'ravn-import-'))
  process.env.RAVN_DATA_DIR = dir
})
afterAll(() => rm(dir, { recursive: true, force: true }))
beforeEach(async () => {
  await resetDatabase()
  f = await createCampaignFixture()
})

test('upload, preview, start and run an import with a mixed file', async () => {
  const row = await createImport(f.orgId, f.userId, { name: 'people.csv', bytes: Buffer.from(csv) })
  expect(row.state).toBe('uploaded')
  expect(existsSync(importFilePath(row.id))).toBe(true)
  const preview = await previewCsv(importFilePath(row.id), 2)
  expect(preview.headers).toEqual(['email', 'First name', 'Plan', 'tags'])
  expect(preview.rows).toEqual([['a@x.io', 'Ola', 'pro', 'vip;beta'], ['not-an-email', 'Bad', 'free', '']])

  const queue = new MemoryQueue()
  const mapping = { email: 'email', firstName: 'First name', tags: 'tags', attributes: { plan: 'Plan' } }
  const other = await createCampaignFixture({ slug: 'other' })
  expect(await startImport(f.orgId, row.id, { mapping, listId: other.listId }, { queue })).toBeNull()
  const started = await startImport(f.orgId, row.id, { mapping, listId: f.listId }, { queue })
  expect(started?.state).toBe('processing')
  expect(queue.take('contacts.import')).toEqual([{ importId: row.id }])
  expect(await startImport(f.orgId, row.id, { mapping, listId: f.listId }, { queue })).toBeNull()

  await handleContactsImport({ importId: row.id })
  const done = await testPrisma.contactImport.findUniqueOrThrow({ where: { id: row.id } })
  expect(done).toMatchObject({ state: 'done', total: 5, imported: 3, skipped: 2 })
  expect(done.errors).toEqual([{ row: 3, reason: expect.stringMatching(/^email: /) }, { row: 5, reason: 'missing email' }])
  expect(done.finishedAt).not.toBeNull()
  expect(existsSync(importFilePath(row.id))).toBe(false)

  const contacts = await testPrisma.contact.findMany({ where: { organizationId: f.orgId }, orderBy: { email: 'asc' }, include: { memberships: true } })
  expect(contacts.map((c) => c.email)).toEqual(['a@x.io', 'b@x.io'])
  expect(contacts[0]).toMatchObject({ firstName: 'Ola2', attributes: { plan: 'team' }, tags: ['vip', 'beta'], source: 'import' })
  expect(contacts[0].memberships).toHaveLength(1)
  expect(contacts[1]).toMatchObject({ firstName: 'Kari', attributes: {} })
  await runImport(row.id)
  expect((await testPrisma.contactImport.findUniqueOrThrow({ where: { id: row.id } })).imported).toBe(3)
})

test('a missing file marks the import failed', async () => {
  const row = await createImport(f.orgId, f.userId, { name: 'x.csv', bytes: Buffer.from('email\na@x.io\n') })
  await startImport(f.orgId, row.id, { mapping: { email: 'email', attributes: {} }, listId: null }, { queue: new MemoryQueue() })
  await rm(importFilePath(row.id))
  await runImport(row.id)
  const failed = await testPrisma.contactImport.findUniqueOrThrow({ where: { id: row.id } })
  expect(failed.state).toBe('failed')
  expect((failed.errors as Array<{ row: number }>)[0].row).toBe(0)
})

test('an invalid stored mapping marks the import failed and removes the file', async () => {
  const row = await createImport(f.orgId, f.userId, { name: 'x.csv', bytes: Buffer.from('email\na@x.io\n') })
  await testPrisma.contactImport.update({ where: { id: row.id }, data: { state: 'processing', mapping: { bogus: true } } })
  await runImport(row.id)
  const failed = await testPrisma.contactImport.findUniqueOrThrow({ where: { id: row.id } })
  expect(failed.state).toBe('failed')
  expect((failed.errors as Array<{ row: number }>)[0].row).toBe(0)
  expect(existsSync(importFilePath(row.id))).toBe(false)
})

test('rejects files over the limit', async () => {
  await expect(createImport(f.orgId, f.userId, { name: 'big.csv', bytes: Buffer.alloc(20 * 1024 * 1024 + 1) })).rejects.toThrow('file_too_large')
})
