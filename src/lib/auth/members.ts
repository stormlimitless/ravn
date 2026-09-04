import type { Role } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'

export class MemberError extends Error {
  constructor(public code: 'last_owner' | 'not_found') {
    super(code)
  }
}

export async function listMembers(organizationId: string) {
  const rows = await prisma.membership.findMany({ where: { organizationId }, include: { user: { select: { id: true, email: true, name: true } } }, orderBy: { createdAt: 'asc' } })
  return rows.map((m) => ({ userId: m.userId, email: m.user.email, name: m.user.name, role: m.role, since: m.createdAt }))
}

async function assertNotLastOwner(organizationId: string, userId: string) {
  const owners = await prisma.membership.findMany({ where: { organizationId, role: 'owner' }, select: { userId: true } })
  if (owners.length === 1 && owners[0].userId === userId) throw new MemberError('last_owner')
}

export async function updateMemberRole(organizationId: string, userId: string, role: Role) {
  if (role !== 'owner') await assertNotLastOwner(organizationId, userId)
  const result = await prisma.membership.updateMany({ where: { organizationId, userId }, data: { role } })
  if (result.count === 0) throw new MemberError('not_found')
}

export async function removeMember(organizationId: string, userId: string) {
  await assertNotLastOwner(organizationId, userId)
  await prisma.membership.deleteMany({ where: { organizationId, userId } })
}

export async function updateOrganization(organizationId: string, input: { name: string; defaultFrom?: string | null; defaultFromName?: string | null }) {
  await prisma.organization.update({
    where: { id: organizationId },
    data: { name: input.name.trim(), defaultFrom: input.defaultFrom?.trim().toLowerCase() || null, defaultFromName: input.defaultFromName?.trim() || null },
  })
}
