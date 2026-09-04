'use server'

import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { AuthError, login, signup } from '@/lib/auth/users'
import { createSession, deleteSession, SESSION_COOKIE } from '@/lib/auth/session'
import { acceptInvitation } from '@/lib/auth/invitations'
import { getCurrentUser, sessionCookieOptions } from '@/lib/auth/current-user'

const SignupSchema = z.object({ email: z.email(), password: z.string().min(10).max(200), name: z.string().min(1).max(100), organizationName: z.string().min(1).max(100) })
const LoginSchema = z.object({ email: z.email(), password: z.string().min(1) })

async function startSession(userId: string) {
  const h = await headers()
  const { token, expiresAt } = await createSession(userId, { ip: h.get('x-forwarded-for')?.split(',')[0]?.trim(), userAgent: h.get('user-agent') ?? undefined })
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
  const result = current
    ? await acceptInvitation(token, { userId: current.id })
    : await acceptInvitation(token, { name: String(formData.get('name') ?? ''), password: String(formData.get('password') ?? '') })
  if (!result) redirect(`/invite/${token}?error=invalid`)
  if (!current) await startSession(result.userId)
  ;(await cookies()).set('ravn_org', result.organizationId, sessionCookieOptions(new Date(Date.now() + 365 * 24 * 3600 * 1000)))
  redirect('/overview')
}
