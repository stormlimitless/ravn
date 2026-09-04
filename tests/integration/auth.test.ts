import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { isSignupAllowed, login, signup } from '@/lib/auth/users'
import { createSession, deleteSession, getSessionUser } from '@/lib/auth/session'
import { acceptInvitation, createInvitation } from '@/lib/auth/invitations'

beforeEach(async () => {
  await resetDatabase()
  process.env.ALLOW_SIGNUP = 'true'
})

test('signup creates user, organization and owner membership', async () => {
  const { userId, organizationId } = await signup({ email: 'a@x.io', password: 'password123', name: 'A', organizationName: 'Acme Inc' })
  const membership = await testPrisma.membership.findUniqueOrThrow({ where: { userId_organizationId: { userId, organizationId } } })
  expect(membership.role).toBe('owner')
  const org = await testPrisma.organization.findUniqueOrThrow({ where: { id: organizationId } })
  expect(org.slug).toBe('acme-inc')
})

test('signup slug is de-duplicated', async () => {
  await signup({ email: 'a@x.io', password: 'password123', name: 'A', organizationName: 'Acme' })
  const second = await signup({ email: 'b@x.io', password: 'password123', name: 'B', organizationName: 'Acme' })
  const org = await testPrisma.organization.findUniqueOrThrow({ where: { id: second.organizationId } })
  expect(org.slug).toBe('acme-2')
})

test('signup is refused when disabled and an organization exists', async () => {
  await signup({ email: 'a@x.io', password: 'password123', name: 'A', organizationName: 'Acme' })
  process.env.ALLOW_SIGNUP = 'false'
  expect(await isSignupAllowed()).toBe(false)
  await expect(signup({ email: 'b@x.io', password: 'password123', name: 'B', organizationName: 'Other' })).rejects.toMatchObject({ code: 'signup_disabled' })
})

test('first signup is allowed even when ALLOW_SIGNUP is false', async () => {
  process.env.ALLOW_SIGNUP = 'false'
  expect(await isSignupAllowed()).toBe(true)
})

test('login and sessions', async () => {
  const { userId } = await signup({ email: 'a@x.io', password: 'password123', name: 'A', organizationName: 'Acme' })
  expect(await login('a@x.io', 'wrong')).toBeNull()
  expect(await login('A@X.IO', 'password123')).toEqual({ userId })
  const { token } = await createSession(userId, { ip: '127.0.0.1', userAgent: 'vitest' })
  expect(await getSessionUser(token)).toMatchObject({ id: userId, email: 'a@x.io' })
  await deleteSession(token)
  expect(await getSessionUser(token)).toBeNull()
})

test('invitation creates membership for a new user', async () => {
  const { organizationId } = await signup({ email: 'a@x.io', password: 'password123', name: 'A', organizationName: 'Acme' })
  const { token } = await createInvitation(organizationId, 'b@x.io', 'member')
  const result = await acceptInvitation(token, { name: 'B', password: 'password123' })
  expect(result?.organizationId).toBe(organizationId)
  const membership = await testPrisma.membership.findFirst({ where: { organizationId, user: { email: 'b@x.io' } } })
  expect(membership?.role).toBe('member')
  expect(await acceptInvitation(token, { name: 'B', password: 'password123' })).toBeNull()
})
