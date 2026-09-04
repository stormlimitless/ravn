import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { Organization, Role } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { getSessionUser, ORG_COOKIE, SESSION_COOKIE, type SessionUser } from './session'

export type OrgContext = { user: SessionUser; org: Organization; role: Role }

export function sessionCookieOptions(expires: Date) {
  return { httpOnly: true as const, sameSite: 'lax' as const, secure: (process.env.PUBLIC_URL ?? '').startsWith('https://'), path: '/' as const, expires }
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const jar = await cookies()
  return getSessionUser(jar.get(SESSION_COOKIE)?.value)
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  return user
}

export async function requireOrg(): Promise<OrgContext> {
  const user = await requireUser()
  const memberships = await prisma.membership.findMany({ where: { userId: user.id }, include: { organization: true }, orderBy: { createdAt: 'asc' } })
  if (memberships.length === 0) redirect('/signup')
  const preferred = (await cookies()).get(ORG_COOKIE)?.value
  const membership = memberships.find((m) => m.organizationId === preferred) ?? memberships[0]
  return { user, org: membership.organization, role: membership.role }
}

export async function requireAdmin(): Promise<OrgContext> {
  const ctx = await requireOrg()
  if (ctx.role === 'member') redirect('/overview')
  return ctx
}
