import { Prisma, type Template, type TemplateVersion } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export type TemplateInput = { slug: string; name: string; subject: string; html: string; text?: string | null; sampleData?: Record<string, unknown> | null; design?: Prisma.InputJsonValue | null }
export type TemplateUpdate = Omit<TemplateInput, 'slug'>
export type TemplateWithVersion = Template & { currentVersion: TemplateVersion }

export class TemplateError extends Error {
  constructor(public code: 'slug_taken' | 'invalid_slug' | 'version_conflict') {
    super(code)
  }
}

function versionData(input: TemplateUpdate, version: number) {
  return {
    version,
    subject: input.subject,
    html: input.html,
    text: input.text ?? null,
    sampleData: (input.sampleData ?? undefined) as Prisma.InputJsonValue | undefined,
    design: input.design ?? undefined,
  }
}

export async function createTemplate(organizationId: string, input: TemplateInput): Promise<TemplateWithVersion> {
  if (!SLUG_PATTERN.test(input.slug)) throw new TemplateError('invalid_slug')
  if (await prisma.template.findUnique({ where: { organizationId_slug: { organizationId, slug: input.slug } } })) throw new TemplateError('slug_taken')
  try {
    return await prisma.$transaction(async (tx) => {
      const template = await tx.template.create({ data: { organizationId, slug: input.slug, name: input.name } })
      const version = await tx.templateVersion.create({ data: { templateId: template.id, ...versionData(input, 1) } })
      const updated = await tx.template.update({ where: { id: template.id }, data: { currentVersionId: version.id } })
      return { ...updated, currentVersion: version }
    })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new TemplateError('slug_taken')
    }
    throw err
  }
}

export async function updateTemplate(organizationId: string, slug: string, input: TemplateUpdate): Promise<TemplateWithVersion | null> {
  const template = await prisma.template.findUnique({ where: { organizationId_slug: { organizationId, slug } } })
  if (!template) return null
  try {
    return await prisma.$transaction(async (tx) => {
      const latest = await tx.templateVersion.findFirst({ where: { templateId: template.id }, orderBy: { version: 'desc' } })
      const version = await tx.templateVersion.create({ data: { templateId: template.id, ...versionData(input, (latest?.version ?? 0) + 1) } })
      const updated = await tx.template.update({ where: { id: template.id }, data: { name: input.name, currentVersionId: version.id } })
      return { ...updated, currentVersion: version }
    })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new TemplateError('version_conflict')
    }
    throw err
  }
}

export async function getTemplate(organizationId: string, slug: string): Promise<TemplateWithVersion | null> {
  const template = await prisma.template.findUnique({ where: { organizationId_slug: { organizationId, slug } }, include: { currentVersion: true } })
  if (!template?.currentVersion) return null
  return template as TemplateWithVersion
}

export async function listTemplates(organizationId: string) {
  return prisma.template.findMany({
    where: { organizationId },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, slug: true, name: true, updatedAt: true, currentVersion: { select: { version: true, subject: true, html: true } } },
  })
}

export async function listTemplateVersions(organizationId: string, slug: string) {
  return prisma.templateVersion.findMany({ where: { template: { organizationId, slug } }, orderBy: { version: 'desc' } })
}

export async function deleteTemplate(organizationId: string, slug: string): Promise<boolean> {
  const result = await prisma.template.deleteMany({ where: { organizationId, slug } })
  return result.count > 0
}
