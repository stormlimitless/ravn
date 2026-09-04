import { prisma } from '@/lib/db/prisma'
import { hashPassword, verifyPassword } from './password'

export class AuthError extends Error {
  constructor(public code: 'signup_disabled' | 'email_taken') {
    super(code)
  }
}

export function slugify(input: string): string {
  return input.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'org'
}

async function uniqueSlug(base: string): Promise<string> {
  let slug = base
  for (let i = 2; await prisma.organization.findUnique({ where: { slug } }); i++) {
    slug = `${base}-${i}`
  }
  return slug
}

export async function isSignupAllowed(): Promise<boolean> {
  if (process.env.ALLOW_SIGNUP !== 'false') return true
  return (await prisma.organization.count()) === 0
}

export async function signup(input: { email: string; password: string; name: string; organizationName: string }) {
  if (!(await isSignupAllowed())) throw new AuthError('signup_disabled')
  const email = input.email.trim().toLowerCase()
  if (await prisma.user.findUnique({ where: { email } })) throw new AuthError('email_taken')
  const slug = await uniqueSlug(slugify(input.organizationName))
  const passwordHash = await hashPassword(input.password)
  const user = await prisma.user.create({
    data: {
      email,
      name: input.name.trim(),
      passwordHash,
      memberships: { create: { role: 'owner', organization: { create: { name: input.organizationName.trim(), slug } } } },
    },
    include: { memberships: true },
  })
  return { userId: user.id, organizationId: user.memberships[0].organizationId }
}

export async function login(email: string, password: string): Promise<{ userId: string } | null> {
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } })
  if (!user) return null
  return (await verifyPassword(password, user.passwordHash)) ? { userId: user.id } : null
}
