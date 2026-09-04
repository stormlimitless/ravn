import { Prisma, type Role } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { randomToken, sha256 } from '@/lib/crypto/tokens'
import { hashPassword } from './password'

const TTL_MS = 7 * 24 * 60 * 60 * 1000

export async function createInvitation(organizationId: string, email: string, role: Role) {
  const token = randomToken()
  await prisma.invitation.create({
    data: { organizationId, email: email.trim().toLowerCase(), role, tokenHash: sha256(token), expiresAt: new Date(Date.now() + TTL_MS) },
  })
  return { token }
}

export async function getInvitation(token: string) {
  const invitation = await prisma.invitation.findUnique({ where: { tokenHash: sha256(token) }, include: { organization: { select: { name: true } } } })
  if (!invitation || invitation.acceptedAt || invitation.expiresAt < new Date()) return null
  return invitation
}

export async function acceptInvitation(
  token: string,
  input: { name: string; password: string } | { userId: string },
): Promise<{ userId: string; organizationId: string } | { error: 'wrong_account' | 'existing_account' } | null> {
  const invitation = await getInvitation(token)
  if (!invitation) return null
  let userId: string
  if ('userId' in input) {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: input.userId } })
    if (user.email.toLowerCase() !== invitation.email.toLowerCase()) return { error: 'wrong_account' }
    userId = input.userId
  } else {
    const existing = await prisma.user.findUnique({ where: { email: invitation.email } })
    if (existing) return { error: 'existing_account' }
    try {
      userId = (
        await prisma.user.create({
          data: { email: invitation.email, name: input.name.trim(), passwordHash: await hashPassword(input.password) },
        })
      ).id
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return { error: 'existing_account' as const }
      throw err
    }
  }
  await prisma.$transaction([
    prisma.membership.upsert({
      where: { userId_organizationId: { userId, organizationId: invitation.organizationId } },
      update: { role: invitation.role },
      create: { userId, organizationId: invitation.organizationId, role: invitation.role },
    }),
    prisma.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } }),
  ])
  return { userId, organizationId: invitation.organizationId }
}

export async function listInvitations(organizationId: string) {
  return prisma.invitation.findMany({ where: { organizationId, acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } })
}
