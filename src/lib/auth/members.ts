import type { Role } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'

export class MemberError extends Error {
  constructor(public code: 'last_owner' | 'not_found' | 'forbidden') {
    super(code)
  }
}

export async function listMembers(organizationId: string) {
  const rows = await prisma.membership.findMany({ where: { organizationId }, include: { user: { select: { id: true, email: true, name: true } } }, orderBy: { createdAt: 'asc' } })
  return rows.map((m) => ({ userId: m.userId, email: m.user.email, name: m.user.name, role: m.role, since: m.createdAt }))
}

export function canManageMember(actorRole: Role, targetRole: Role, newRole?: Role): boolean {
  if (actorRole === 'owner') return true
  if (actorRole === 'admin') return targetRole !== 'owner' && newRole !== 'owner'
  return false
}

async function assertNotLastOwner(organizationId: string, userId: string) {
  const owners = await prisma.membership.findMany({ where: { organizationId, role: 'owner' }, select: { userId: true } })
  if (owners.length === 1 && owners[0].userId === userId) throw new MemberError('last_owner')
}

async function findMembership(organizationId: string, userId: string) {
  const membership = await prisma.membership.findUnique({ where: { userId_organizationId: { userId, organizationId } } })
  if (!membership) throw new MemberError('not_found')
  return membership
}

export async function updateMemberRole(organizationId: string, userId: string, role: Role, actor: { userId: string; role: Role }) {
  const target = await findMembership(organizationId, userId)
  if (!canManageMember(actor.role, target.role, role)) throw new MemberError('forbidden')
  if (role !== 'owner') await assertNotLastOwner(organizationId, userId)
  const result = await prisma.membership.updateMany({ where: { organizationId, userId }, data: { role } })
  if (result.count === 0) throw new MemberError('not_found')
}

export async function removeMember(organizationId: string, userId: string, actor: { userId: string; role: Role }) {
  const target = await findMembership(organizationId, userId)
  if (actor.userId !== userId && !canManageMember(actor.role, target.role)) throw new MemberError('forbidden')
  await assertNotLastOwner(organizationId, userId)
  await prisma.membership.deleteMany({ where: { organizationId, userId } })
}

export async function updateOrganization(organizationId: string, input: { name: string; defaultFrom?: string | null; defaultFromName?: string | null; postalAddress?: string | null; sunsetAfter?: number | null; archiveEnabled?: boolean }) {
  await prisma.organization.update({
    where: { id: organizationId },
    data: {
      name: input.name.trim(),
      defaultFrom: input.defaultFrom?.trim().toLowerCase() || null,
      defaultFromName: input.defaultFromName?.trim() || null,
      postalAddress: input.postalAddress?.trim() || null,
      ...(input.sunsetAfter !== undefined ? { sunsetAfter: input.sunsetAfter } : {}),
      ...(input.archiveEnabled !== undefined ? { archiveEnabled: input.archiveEnabled } : {}),
    },
  })
}
