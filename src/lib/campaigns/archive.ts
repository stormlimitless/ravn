import { prisma } from '@/lib/db/prisma'
import { renderTemplate } from '@/lib/email/render'
import { variantSubjects } from './ab-test'
import { stripSetup } from './audience-targeting'
import { ensurePostalAddress } from './footer'

export const ARCHIVE_PAGE_SIZE = 30

/** What a reader who is nobody in particular sees: merge tags about a contact render empty. */
const READER = { contact: { email: '', firstName: '', lastName: '' }, unsubscribeUrl: '#', webVersionUrl: '#' }

const PUBLIC = { state: 'sent', hideFromArchive: false, html: { not: null } } as const

type ArchiveOrg = { id: string; name: string; slug: string }

async function archiveOrg(slug: string): Promise<ArchiveOrg | null> {
  return prisma.organization.findFirst({ where: { slug, archiveEnabled: true }, select: { id: true, name: true, slug: true } })
}

/** The subject the most readers got: the winner of an A/B test, otherwise the subject. */
function sentSubject(c: { subject: string; testSubjects: string[]; testWinner: number | null }): string {
  return variantSubjects(c)[c.testWinner ?? 0] ?? c.subject
}

function plainSubject(subject: string): string {
  try {
    return renderTemplate({ subject, html: '' }, READER).subject
  } catch {
    return subject
  }
}

export type ArchiveEntry = { id: string; subject: string; sentAt: Date }

export async function listArchive(slug: string, page: number): Promise<{ org: ArchiveOrg; entries: ArchiveEntry[]; hasMore: boolean } | null> {
  const org = await archiveOrg(slug)
  if (!org) return null
  const rows = await prisma.campaign.findMany({
    where: { organizationId: org.id, ...PUBLIC },
    orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * ARCHIVE_PAGE_SIZE,
    take: ARCHIVE_PAGE_SIZE + 1,
    select: { id: true, subject: true, testSubjects: true, testWinner: true, completedAt: true, startedAt: true, createdAt: true },
  })
  return {
    org,
    hasMore: rows.length > ARCHIVE_PAGE_SIZE,
    entries: rows.slice(0, ARCHIVE_PAGE_SIZE).map((c) => ({ id: c.id, subject: plainSubject(sentSubject(c)), sentAt: c.completedAt ?? c.startedAt ?? c.createdAt })),
  }
}

export type ArchivedEmail = ArchiveEntry & { org: ArchiveOrg; html: string }

export async function archivedEmail(slug: string, id: string): Promise<ArchivedEmail | null> {
  const org = await archiveOrg(slug)
  if (!org) return null
  const c = await prisma.campaign.findFirst({ where: { id, organizationId: org.id, ...PUBLIC } })
  if (!c?.html) return null
  const { postalAddress } = await prisma.organization.findUniqueOrThrow({ where: { id: org.id }, select: { postalAddress: true } })
  const source = ensurePostalAddress({ subject: sentSubject(c), html: stripSetup(c.html), text: null }, postalAddress)
  let rendered: { subject: string; html: string }
  try {
    rendered = renderTemplate(source, { ...READER, campaign: { name: c.name, subject: source.subject } })
  } catch {
    return null
  }
  return { id: c.id, org, subject: rendered.subject, html: rendered.html, sentAt: c.completedAt ?? c.startedAt ?? c.createdAt }
}
