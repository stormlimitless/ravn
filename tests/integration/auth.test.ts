import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { isSignupAllowed, login, setSignupEnabled, signup } from '@/lib/auth/users'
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

test('an owner can disable new signups without the env variable', async () => {
  await signup({ email: 'a@x.io', password: 'password123', name: 'A', organizationName: 'Acme' })
  await setSignupEnabled(false)
  expect(await isSignupAllowed()).toBe(false)
  await expect(signup({ email: 'b@x.io', password: 'password123', name: 'B', organizationName: 'Other' })).rejects.toMatchObject({ code: 'signup_disabled' })
  await setSignupEnabled(true)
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
  expect(result && 'organizationId' in result ? result.organizationId : null).toBe(organizationId)
  const membership = await testPrisma.membership.findFirst({ where: { organizationId, user: { email: 'b@x.io' } } })
  expect(membership?.role).toBe('member')
  expect(await acceptInvitation(token, { name: 'B', password: 'password123' })).toBeNull()
})

test('invitation accept rejects a logged-in user with a different email', async () => {
  const { organizationId } = await signup({ email: 'a@x.io', password: 'password123', name: 'A', organizationName: 'Acme' })
  const { userId: otherUserId } = await signup({ email: 'other@x.io', password: 'password123', name: 'Other', organizationName: 'Other Org' })
  const { token } = await createInvitation(organizationId, 'invited@x.io', 'member')
  const result = await acceptInvitation(token, { userId: otherUserId })
  expect(result).toEqual({ error: 'wrong_account' })
  const membership = await testPrisma.membership.findFirst({ where: { organizationId, userId: otherUserId } })
  expect(membership).toBeNull()
})

test('anonymous invitation accept rejects an email that already has an account', async () => {
  const { organizationId } = await signup({ email: 'a@x.io', password: 'password123', name: 'A', organizationName: 'Acme' })
  const existing = await signup({ email: 'invited@x.io', password: 'original-password', name: 'Invited', organizationName: 'Invited Org' })
  const before = await testPrisma.user.findUniqueOrThrow({ where: { id: existing.userId } })
  const { token } = await createInvitation(organizationId, 'invited@x.io', 'member')
  const result = await acceptInvitation(token, { name: 'Someone Else', password: 'attacker-password' })
  expect(result).toEqual({ error: 'existing_account' })
  const membership = await testPrisma.membership.findFirst({ where: { organizationId, userId: existing.userId } })
  expect(membership).toBeNull()
  const after = await testPrisma.user.findUniqueOrThrow({ where: { id: existing.userId } })
  expect(after.passwordHash).toBe(before.passwordHash)
})
