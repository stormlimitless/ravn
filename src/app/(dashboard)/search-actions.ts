'use server'

import { requireOrg } from '@/lib/auth/current-user'
import { prisma } from '@/lib/db/prisma'

export type SearchHit = { kind: 'Campaign' | 'Contact' | 'Template' | 'List' | 'Segment'; label: string; detail: string | null; href: string }

const TAKE = 5

export async function searchAction(raw: string): Promise<SearchHit[]> {
  const { org } = await requireOrg()
  const q = raw.trim().slice(0, 100)
  if (q.length < 2) return []
  const has = { contains: q, mode: 'insensitive' as const }
  const organizationId = org.id
  const [campaigns, contacts, templates, lists, segments] = await Promise.all([
    prisma.campaign.findMany({ where: { organizationId, OR: [{ name: has }, { subject: has }] }, orderBy: { updatedAt: 'desc' }, take: TAKE, select: { id: true, name: true, subject: true } }),
    prisma.contact.findMany({ where: { organizationId, OR: [{ email: has }, { firstName: has }, { lastName: has }] }, orderBy: { createdAt: 'desc' }, take: TAKE, select: { id: true, email: true, firstName: true, lastName: true } }),
    prisma.template.findMany({ where: { organizationId, OR: [{ name: has }, { slug: has }] }, orderBy: { updatedAt: 'desc' }, take: TAKE, select: { slug: true, name: true } }),
    prisma.list.findMany({ where: { organizationId, name: has }, take: TAKE, select: { slug: true, name: true } }),
    prisma.segment.findMany({ where: { organizationId, name: has }, take: TAKE, select: { slug: true, name: true } }),
  ])
  return [
    ...campaigns.map((c) => ({ kind: 'Campaign' as const, label: c.name, detail: c.subject || null, href: `/campaigns/${c.id}` })),
    ...contacts.map((c) => ({ kind: 'Contact' as const, label: c.email, detail: [c.firstName, c.lastName].filter(Boolean).join(' ') || null, href: `/contacts/${c.id}` })),
    ...templates.map((t) => ({ kind: 'Template' as const, label: t.name, detail: t.slug, href: `/templates/${t.slug}` })),
    ...lists.map((l) => ({ kind: 'List' as const, label: l.name, detail: null, href: `/lists/${l.slug}` })),
    ...segments.map((s) => ({ kind: 'Segment' as const, label: s.name, detail: null, href: `/segments/${s.slug}` })),
  ]
}
