import { Prisma, type Form } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { cursorPage } from '@/lib/api/pagination'
import type { FormInput } from './schemas'

export class FormError extends Error {
  constructor(readonly code: 'not_found' | 'slug_taken', message: string) {
    super(message)
    this.name = 'FormError'
  }
}

async function ownedOrThrow(organizationId: string, id: string): Promise<Form> {
  const form = await prisma.form.findFirst({ where: { id, organizationId } })
  if (!form) throw new FormError('not_found', 'Form not found.')
  return form
}

function dataFor(input: FormInput) {
  return {
    slug: input.slug,
    name: input.name,
    status: input.status,
    heading: input.heading,
    description: input.description,
    fields: input.fields as Prisma.InputJsonValue,
    listId: input.listId,
    redirectUrl: input.redirectUrl,
    submitLabel: input.submitLabel,
  }
}

// The slug is globally unique (see schema comment), so the check isn't org-scoped — a slug
// taken by another organization's form is just as unavailable as one of your own.
export async function createForm(organizationId: string, input: FormInput): Promise<Form> {
  const taken = await prisma.form.findUnique({ where: { slug: input.slug } })
  if (taken) throw new FormError('slug_taken', 'A form with that slug already exists.')
  return prisma.form.create({ data: { organizationId, ...dataFor(input) } })
}

export async function updateForm(organizationId: string, id: string, input: FormInput): Promise<Form> {
  const existing = await ownedOrThrow(organizationId, id)
  if (existing.slug !== input.slug) {
    const taken = await prisma.form.findUnique({ where: { slug: input.slug } })
    if (taken) throw new FormError('slug_taken', 'A form with that slug already exists.')
  }
  return prisma.form.update({ where: { id }, data: dataFor(input) })
}

export async function deleteForm(organizationId: string, id: string): Promise<void> {
  await ownedOrThrow(organizationId, id)
  await prisma.form.delete({ where: { id } })
}

export async function getForm(organizationId: string, id: string): Promise<Form | null> {
  return prisma.form.findFirst({ where: { id, organizationId } })
}

export async function getPublishedFormBySlug(slug: string): Promise<Form | null> {
  return prisma.form.findFirst({ where: { slug, status: 'published' } })
}

export async function getFormBySlug(organizationId: string, slug: string): Promise<Form | null> {
  return prisma.form.findFirst({ where: { slug, organizationId } })
}

export async function listForms(organizationId: string, opts: { cursor?: string; limit?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.form.findFirst({ where: { id: opts.cursor, organizationId }, select: { id: true } })
    if (!owned) return { items: [] as Form[], nextCursor: null }
  }
  const rows = await prisma.form.findMany({
    where: { organizationId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}

export async function submissionCount(organizationId: string, formIds: string[]): Promise<Map<string, number>> {
  if (formIds.length === 0) return new Map()
  const rows = await prisma.formSubmission.groupBy({ by: ['formId'], where: { form: { organizationId }, formId: { in: formIds } }, _count: { _all: true } })
  return new Map(rows.map((r) => [r.formId, r._count._all]))
}

export async function listSubmissions(organizationId: string, formId: string, opts: { cursor?: string; limit?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.formSubmission.findFirst({ where: { id: opts.cursor, formId, form: { organizationId } }, select: { id: true } })
    if (!owned) return { items: [], nextCursor: null }
  }
  const rows = await prisma.formSubmission.findMany({
    where: { formId, form: { organizationId } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}

// A visitor can submit the same (public, unauthenticated) form far faster than any dashboard
// user — there is no API key to rate-limit against, so the submissions table itself is the
// rate-limit source: count this form's recent rows from the same IP before accepting another.
export async function recentSubmissionsFromIp(formId: string, ip: string, windowMs: number): Promise<number> {
  return prisma.formSubmission.count({ where: { formId, ip, createdAt: { gte: new Date(Date.now() - windowMs) } } })
}

export async function recordSubmission(formId: string, contactId: string | null, ip: string | null, data: Record<string, unknown>) {
  return prisma.formSubmission.create({ data: { formId, contactId, ip, data: data as Prisma.InputJsonValue } })
}
