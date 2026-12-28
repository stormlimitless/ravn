import { createReadStream } from 'node:fs'
import { mkdir, open, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { parse } from 'csv-parse'
import { parse as parseSync } from 'csv-parse/sync'
import type { ContactImport, Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { findSuppressed, normalizeEmail } from '@/lib/email/suppression'
import type { Queue } from '@/lib/queue/queue'
import { ATTRIBUTE_KEY, ContactInputSchema, upsertContact, type ContactInput } from './contacts'
import { subscribeToList } from './memberships'
import { addressIssue, describeAddressIssue } from './address-quality'

export const MAX_IMPORT_BYTES = 20 * 1024 * 1024
const BATCH = 500
const MAX_ERRORS = 100

export const ImportMappingSchema = z.object({
  email: z.string().min(1),
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  tags: z.string().min(1).optional(),
  attributes: z.record(z.string().regex(ATTRIBUTE_KEY), z.string().min(1)).default({}),
})

export type ImportMapping = z.infer<typeof ImportMappingSchema>
export type ImportRowError = { row: number; reason: string }

export const SKIP_REASONS = ['invalid', 'duplicate', 'role', 'disposable', 'typo', 'suppressed'] as const
export type SkipReason = (typeof SKIP_REASONS)[number]

/** Stored in ContactImport.errors: per-reason totals plus the first MAX_ERRORS rows. */
export type ImportErrors = { counts: Partial<Record<SkipReason, number>>; rows: ImportRowError[] }

/** Imports that ran before per-reason counts existed stored a bare array of rows. */
export function readImportErrors(value: unknown): ImportErrors {
  if (Array.isArray(value)) return { counts: {}, rows: value as ImportRowError[] }
  return value as ImportErrors
}

export function importsDir(): string {
  return path.join(process.env.RAVN_DATA_DIR ?? './data', 'imports')
}

export function importFilePath(importId: string): string {
  return path.join(importsDir(), `${importId}.csv`)
}

export function attributeKeyFor(header: string): string {
  const cleaned = header.trim().replace(/[^a-zA-Z0-9_]/g, '_')
  return (/^[a-zA-Z]/.test(cleaned) ? cleaned : `a_${cleaned}`).slice(0, 64)
}

export type ColumnRole = 'skip' | 'email' | 'firstName' | 'lastName' | 'tags' | 'attribute'
export const COLUMN_ROLES: ColumnRole[] = ['skip', 'email', 'firstName', 'lastName', 'tags', 'attribute']

export function mappingFromForm(entries: Array<[string, string]>): { ok: true; mapping: ImportMapping } | { ok: false; error: string } {
  const roles = new Map<string, ColumnRole>()
  const keys = new Map<string, string>()
  for (const [name, value] of entries) {
    if (name.startsWith('map:') && COLUMN_ROLES.includes(value as ColumnRole)) roles.set(name.slice(4), value as ColumnRole)
    if (name.startsWith('attr:')) keys.set(name.slice(5), value.trim())
  }
  const emails = [...roles].filter(([, role]) => role === 'email').map(([header]) => header)
  if (emails.length !== 1) return { ok: false, error: 'Choose exactly one email column.' }
  const single = (role: ColumnRole) => [...roles].find(([, r]) => r === role)?.[0]
  const attributes: Record<string, string> = {}
  for (const [header, role] of roles) {
    if (role !== 'attribute') continue
    const key = keys.get(header) ?? ''
    if (!ATTRIBUTE_KEY.test(key)) return { ok: false, error: `Attribute key for column "${header}" must start with a letter and contain only letters, digits and underscores.` }
    if (key in attributes) return { ok: false, error: `Attribute key "${key}" is used by more than one column.` }
    attributes[key] = header
  }
  const parsed = ImportMappingSchema.safeParse({ email: emails[0], firstName: single('firstName'), lastName: single('lastName'), tags: single('tags'), attributes })
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  return { ok: true, mapping: parsed.data }
}

export function guessMapping(headers: string[]): ImportMapping {
  const find = (re: RegExp) => headers.find((h) => re.test(h.trim()))
  return {
    email: find(/^e-?mail( ?address)?$/i) ?? headers[0] ?? '',
    firstName: find(/^(first[ _-]?name|given[ _-]?name|fornavn)$/i),
    lastName: find(/^(last[ _-]?name|surname|family[ _-]?name|etternavn)$/i),
    tags: find(/^tags?$/i),
    attributes: {},
  }
}

function cell(row: Record<string, string>, column: string | undefined): string | undefined {
  if (!column) return undefined
  const value = row[column]?.trim()
  return value ? value : undefined
}

export function mapRow(row: Record<string, string>, mapping: ImportMapping): { ok: true; input: ContactInput } | { ok: false; reason: string } {
  const email = cell(row, mapping.email)
  if (!email) return { ok: false, reason: 'missing email' }
  const attributes: Record<string, string> = {}
  for (const [key, column] of Object.entries(mapping.attributes)) {
    const value = cell(row, column)
    if (value !== undefined) attributes[key] = value
  }
  const tags = cell(row, mapping.tags)
  const parsed = ContactInputSchema.safeParse({
    email,
    firstName: cell(row, mapping.firstName),
    lastName: cell(row, mapping.lastName),
    attributes,
    tags: tags ? tags.split(/[;,]/).map((t) => t.trim()).filter(Boolean) : undefined,
    source: 'import',
  })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, reason: `${issue.path.join('.') || 'row'}: ${issue.message}` }
  }
  return { ok: true, input: parsed.data }
}

export async function previewCsv(filePath: string, rows = 5): Promise<{ headers: string[]; rows: string[][] }> {
  const handle = await open(filePath, 'r')
  try {
    const buffer = Buffer.alloc(64 * 1024)
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
    let text = buffer.subarray(0, bytesRead).toString('utf8')
    if (bytesRead === buffer.length) {
      const lastNewline = text.lastIndexOf('\n')
      text = lastNewline === -1 ? '' : text.slice(0, lastNewline)
    }
    const records = parseSync(text, { to_line: rows + 1, bom: true, relax_column_count: true, relax_quotes: true, skip_empty_lines: true, trim: true }) as string[][]
    return { headers: records[0] ?? [], rows: records.slice(1) }
  } finally {
    await handle.close()
  }
}

export async function createImport(organizationId: string, createdById: string, file: { name: string; bytes: Buffer }): Promise<ContactImport> {
  if (file.bytes.length > MAX_IMPORT_BYTES) throw new Error('file_too_large')
  const row = await prisma.contactImport.create({ data: { organizationId, createdById, fileName: file.name.slice(0, 200) } })
  await mkdir(importsDir(), { recursive: true })
  await writeFile(importFilePath(row.id), file.bytes)
  return row
}

export async function startImport(organizationId: string, importId: string, opts: { mapping: ImportMapping; listId: string | null }, deps: { queue: Queue }): Promise<ContactImport | null> {
  if (opts.listId) {
    const list = await prisma.list.findFirst({ where: { id: opts.listId, organizationId }, select: { id: true } })
    if (!list) return null
  }
  const mapping = ImportMappingSchema.parse(opts.mapping)
  const updated = await prisma.contactImport.updateMany({
    where: { id: importId, organizationId, state: 'uploaded' },
    data: { state: 'processing', mapping: mapping as Prisma.InputJsonValue, listId: opts.listId },
  })
  if (updated.count === 0) return null
  await deps.queue.enqueue('contacts.import', { importId }, { singletonKey: importId })
  return prisma.contactImport.findUniqueOrThrow({ where: { id: importId } })
}

// An upload whose mapping step was never finished keeps a CSV of contact data on disk forever, so it is dropped and the row closed.
export async function cleanupAbandonedImports(organizationId: string, olderThan = 24 * 3600_000): Promise<number> {
  const rows = await prisma.contactImport.findMany({
    where: { organizationId, state: 'uploaded', createdAt: { lt: new Date(Date.now() - olderThan) } },
    select: { id: true },
  })
  let cleaned = 0
  for (const row of rows) {
    await rm(importFilePath(row.id), { force: true })
    const updated = await prisma.contactImport.updateMany({
      where: { id: row.id, state: 'uploaded' },
      data: { state: 'failed', finishedAt: new Date(), errors: { counts: {}, rows: [{ row: 0, reason: 'abandoned before start' }] } satisfies ImportErrors },
    })
    cleaned += updated.count
  }
  return cleaned
}

export async function runImport(importId: string): Promise<void> {
  const row = await prisma.contactImport.findUnique({ where: { id: importId } })
  if (!row || row.state !== 'processing') return
  const filePath = importFilePath(importId)
  let total = 0
  let imported = 0
  let skipped = 0
  const errors: ImportErrors = { counts: {}, rows: [] }
  const skip = (line: number, reason: SkipReason, detail: string) => {
    skipped++
    errors.counts[reason] = (errors.counts[reason] ?? 0) + 1
    if (errors.rows.length < MAX_ERRORS) errors.rows.push({ row: line, reason: detail })
  }
  const save = (data: { state?: 'done' | 'failed'; finishedAt?: Date } = {}) => {
    errors.rows.sort((a, b) => a.row - b.row)
    return prisma.contactImport.update({ where: { id: importId }, data: { total, imported, skipped, errors: errors as unknown as Prisma.InputJsonValue, ...data } })
  }
  const firstRowOf = new Map<string, number>()
  const pending: Array<{ line: number; input: ContactInput }> = []
  // Suppressions are looked up a batch at a time rather than once per row.
  const flush = async () => {
    const suppressed = new Set(await findSuppressed(row.organizationId, pending.map((p) => p.input.email)))
    for (const { line, input } of pending) {
      if (suppressed.has(normalizeEmail(input.email))) {
        skip(line, 'suppressed', 'on the suppression list')
        continue
      }
      const { contact } = await upsertContact(row.organizationId, input)
      if (row.listId) await subscribeToList(row.organizationId, contact.id, row.listId)
      imported++
    }
    pending.length = 0
  }
  try {
    const mapping = ImportMappingSchema.parse(row.mapping)
    const source = createReadStream(filePath)
    const parser = source.pipe(parse({ columns: true, bom: true, skip_empty_lines: true, relax_column_count: true, trim: true }))
    // pipe() does not forward source errors, so a missing file needs an explicit destroy to fail the import instead of hanging.
    source.on('error', (err) => parser.destroy(err))
    for await (const record of parser as AsyncIterable<Record<string, string>>) {
      if (total > 0 && total % BATCH === 0) await save()
      total++
      const line = total + 1
      const mapped = mapRow(record, mapping)
      if (!mapped.ok) {
        skip(line, 'invalid', mapped.reason)
        continue
      }
      const email = normalizeEmail(mapped.input.email)
      const first = firstRowOf.get(email)
      if (first !== undefined) {
        skip(line, 'duplicate', `duplicate of row ${first}`)
        continue
      }
      firstRowOf.set(email, line)
      const issue = addressIssue(email)
      if (issue) {
        skip(line, issue.kind, describeAddressIssue(issue))
        continue
      }
      pending.push({ line, input: mapped.input })
      if (pending.length === BATCH) await flush()
    }
    await flush()
    await save({ state: 'done', finishedAt: new Date() })
  } catch (err) {
    errors.rows.unshift({ row: 0, reason: (err instanceof Error ? err.message : String(err)).slice(0, 500) })
    await save({ state: 'failed', finishedAt: new Date() })
  } finally {
    await rm(filePath, { force: true })
  }
}
