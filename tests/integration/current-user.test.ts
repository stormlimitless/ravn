import { beforeEach, expect, test, vi } from 'vitest'
import { resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createSession } from '@/lib/auth/session'

const cookieStore = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (cookieStore.has(name) ? { value: cookieStore.get(name) } : undefined) }),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`)
  },
}))

const { requireOrg, getCurrentUser, sessionCookieOptions } = await import('@/lib/auth/current-user')

beforeEach(async () => {
  await resetDatabase()
  cookieStore.clear()
})

test('redirects to login without a session', async () => {
  expect(await getCurrentUser()).toBeNull()
  await expect(requireOrg()).rejects.toThrow('REDIRECT:/login')
})

test('resolves the user and first organization', async () => {
  const { org, user } = await createTestOrg()
  cookieStore.set('ravn_session', (await createSession(user.id)).token)
  const ctx = await requireOrg()
  expect(ctx.org.id).toBe(org.id)
  expect(ctx.role).toBe('owner')
})

test('cookie options follow PUBLIC_URL scheme', () => {
  process.env.PUBLIC_URL = 'https://ravn.example.com'
  expect(sessionCookieOptions(new Date()).secure).toBe(true)
  process.env.PUBLIC_URL = 'http://localhost:3000'
  expect(sessionCookieOptions(new Date()).secure).toBe(false)
})
