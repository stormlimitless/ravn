'use server'

import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { AuthError, login, signup } from '@/lib/auth/users'
import { createSession, deleteSession, ORG_COOKIE, SESSION_COOKIE } from '@/lib/auth/session'
import { acceptInvitation } from '@/lib/auth/invitations'
import { getCurrentUser, sessionCookieOptions } from '@/lib/auth/current-user'

const SignupSchema = z.object({ email: z.email(), password: z.string().min(10).max(200), name: z.string().min(1).max(100), organizationName: z.string().min(1).max(100) })
const LoginSchema = z.object({ email: z.email(), password: z.string().min(1) })
const AcceptInviteSchema = z.object({ name: z.string().min(1).max(100), password: z.string().min(10).max(200) })

async function startSession(userId: string) {
  const h = await headers()
  // Informational only, never used for authorization: a client can send any value here.
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim()
  const { token, expiresAt } = await createSession(userId, { ip, userAgent: h.get('user-agent') ?? undefined })
  ;(await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt))
}

export async function signupAction(formData: FormData) {
  const parsed = SignupSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) redirect('/signup?error=invalid')
  try {
    const { userId } = await signup(parsed.data)
    await startSession(userId)
  } catch (err) {
    if (err instanceof AuthError) redirect(`/signup?error=${err.code}`)
    throw err
  }
  redirect('/overview')
}

export async function loginAction(formData: FormData) {
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) redirect('/login?error=invalid')
  const result = await login(parsed.data.email, parsed.data.password)
  if (!result) redirect('/login?error=invalid')
  await startSession(result.userId)
  redirect('/overview')
}

export async function logoutAction() {
  const jar = await cookies()
  await deleteSession(jar.get(SESSION_COOKIE)?.value)
  jar.delete(SESSION_COOKIE)
  redirect('/login')
}

export async function acceptInviteAction(formData: FormData) {
  const token = String(formData.get('token') ?? '')
  const current = await getCurrentUser()
  let result
  if (current) {
    result = await acceptInvitation(token, { userId: current.id })
  } else {
    const parsed = AcceptInviteSchema.safeParse(Object.fromEntries(formData))
    if (!parsed.success) redirect(`/invite/${token}?error=invalid`)
    result = await acceptInvitation(token, parsed.data)
  }
  if (!result) redirect(`/invite/${token}?error=invalid`)
  if ('error' in result) redirect(`/invite/${token}?error=${result.error}`)
  if (!current) await startSession(result.userId)
  ;(await cookies()).set(ORG_COOKIE, result.organizationId, sessionCookieOptions(new Date(Date.now() + 365 * 24 * 3600 * 1000)))
  redirect('/overview')
}
