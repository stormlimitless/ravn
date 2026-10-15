import { Prisma, type Survey } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { cursorPage } from '@/lib/api/pagination'
import type { SurveyInput } from './schemas'

export class SurveyError extends Error {
  constructor(readonly code: 'not_found' | 'slug_taken', message: string) {
    super(message)
    this.name = 'SurveyError'
  }
}

async function ownedOrThrow(organizationId: string, id: string): Promise<Survey> {
  const survey = await prisma.survey.findFirst({ where: { id, organizationId } })
  if (!survey) throw new SurveyError('not_found', 'Survey not found.')
  return survey
}

function dataFor(input: SurveyInput) {
  return {
    slug: input.slug,
    name: input.name,
    status: input.status,
    heading: input.heading,
    description: input.description,
    collectEmail: input.collectEmail,
    questions: input.questions as Prisma.InputJsonValue,
    thankYouMessage: input.thankYouMessage,
  }
}

// The slug is globally unique (see schema comment on Survey), so the check isn't org-scoped —
// a slug taken by another organization's survey is just as unavailable as one of your own.
export async function createSurvey(organizationId: string, input: SurveyInput): Promise<Survey> {
  const taken = await prisma.survey.findUnique({ where: { slug: input.slug } })
  if (taken) throw new SurveyError('slug_taken', 'A survey with that slug already exists.')
  return prisma.survey.create({ data: { organizationId, ...dataFor(input) } })
}

export async function updateSurvey(organizationId: string, id: string, input: SurveyInput): Promise<Survey> {
  const existing = await ownedOrThrow(organizationId, id)
  if (existing.slug !== input.slug) {
    const taken = await prisma.survey.findUnique({ where: { slug: input.slug } })
    if (taken) throw new SurveyError('slug_taken', 'A survey with that slug already exists.')
  }
  return prisma.survey.update({ where: { id }, data: dataFor(input) })
}

export async function deleteSurvey(organizationId: string, id: string): Promise<void> {
  await ownedOrThrow(organizationId, id)
  await prisma.survey.delete({ where: { id } })
}

export async function getSurveyBySlug(organizationId: string, slug: string): Promise<Survey | null> {
  return prisma.survey.findFirst({ where: { slug, organizationId } })
}

export async function getPublishedSurveyBySlug(slug: string): Promise<Survey | null> {
  return prisma.survey.findFirst({ where: { slug, status: 'published' } })
}

export async function listSurveys(organizationId: string, opts: { cursor?: string; limit?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.survey.findFirst({ where: { id: opts.cursor, organizationId }, select: { id: true } })
    if (!owned) return { items: [] as Survey[], nextCursor: null }
  }
  const rows = await prisma.survey.findMany({
    where: { organizationId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}

export async function responseCount(organizationId: string, surveyIds: string[]): Promise<Map<string, number>> {
  if (surveyIds.length === 0) return new Map()
  const rows = await prisma.surveyResponse.groupBy({ by: ['surveyId'], where: { survey: { organizationId }, surveyId: { in: surveyIds } }, _count: { _all: true } })
  return new Map(rows.map((r) => [r.surveyId, r._count._all]))
}

export async function listResponses(organizationId: string, surveyId: string, opts: { cursor?: string; limit?: number } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100)
  if (opts.cursor) {
    const owned = await prisma.surveyResponse.findFirst({ where: { id: opts.cursor, surveyId, survey: { organizationId } }, select: { id: true } })
    if (!owned) return { items: [], nextCursor: null }
  }
  const rows = await prisma.surveyResponse.findMany({
    where: { surveyId, survey: { organizationId } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  })
  return cursorPage(rows, limit)
}

// Same reasoning as Forms: no API key exists for a public respondent, so the responses table
// itself is the rate-limit source — count this survey's recent rows from the same IP.
export async function recentResponsesFromIp(surveyId: string, ip: string, windowMs: number): Promise<number> {
  return prisma.surveyResponse.count({ where: { surveyId, ip, createdAt: { gte: new Date(Date.now() - windowMs) } } })
}

export async function recordResponse(surveyId: string, contactId: string | null, ip: string | null, answers: Record<string, unknown>) {
  return prisma.surveyResponse.create({ data: { surveyId, contactId, ip, answers: answers as Prisma.InputJsonValue } })
}
