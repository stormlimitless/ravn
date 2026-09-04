import { prisma } from '@/lib/db/prisma'
import { randomToken, sha256 } from '@/lib/crypto/tokens'

export const SESSION_COOKIE = 'ravn_session'
export const ORG_COOKIE = 'ravn_org'
const TTL_MS = 30 * 24 * 60 * 60 * 1000

export type SessionUser = { id: string; email: string; name: string }

export async function createSession(userId: string, ctx: { ip?: string; userAgent?: string } = {}) {
  const token = randomToken()
  const expiresAt = new Date(Date.now() + TTL_MS)
  await prisma.session.create({
    data: { userId, tokenHash: sha256(token), expiresAt, ip: ctx.ip ?? null, userAgent: ctx.userAgent?.slice(0, 300) ?? null },
  })
  return { token, expiresAt }
}

export async function getSessionUser(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { select: { id: true, email: true, name: true } } },
  })
  if (!session) return null
  if (session.expiresAt < new Date()) {
    await prisma.session.delete({ where: { id: session.id } })
    return null
  }
  return session.user
}

export async function deleteSession(token: string | undefined) {
  if (!token) return
  await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } })
}
