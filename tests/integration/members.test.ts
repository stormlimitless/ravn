import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { canManageMember, listMembers, removeMember, updateMemberRole, updateOrganization } from '@/lib/auth/members'

beforeEach(resetDatabase)

test('members can be listed, promoted and removed, but not the last owner', async () => {
  const { org, user } = await createTestOrg()
  const other = await testPrisma.user.create({ data: { email: 'b@x.io', name: 'B', passwordHash: 'x', memberships: { create: { organizationId: org.id, role: 'member' } } } })
  expect((await listMembers(org.id)).map((m) => m.role)).toEqual(['owner', 'member'])
  await updateMemberRole(org.id, other.id, 'admin', { userId: user.id, role: 'owner' })
  await expect(removeMember(org.id, user.id, { userId: user.id, role: 'owner' })).rejects.toMatchObject({ code: 'last_owner' })
  await updateMemberRole(org.id, other.id, 'owner', { userId: user.id, role: 'owner' })
  await removeMember(org.id, user.id, { userId: user.id, role: 'owner' })
  expect(await listMembers(org.id)).toHaveLength(1)
})

test('updateOrganization stores default from', async () => {
  const { org } = await createTestOrg()
  await updateOrganization(org.id, { name: 'Acme Inc', defaultFrom: 'hello@acme.io', defaultFromName: 'Acme' })
  const updated = await testPrisma.organization.findUniqueOrThrow({ where: { id: org.id } })
  expect(updated).toMatchObject({ name: 'Acme Inc', defaultFrom: 'hello@acme.io', defaultFromName: 'Acme' })
})

test('canManageMember enforces the owner/admin/member matrix', () => {
  expect(canManageMember('owner', 'member', 'admin')).toBe(true)
  expect(canManageMember('owner', 'admin', 'member')).toBe(true)
  expect(canManageMember('owner', 'owner', 'member')).toBe(true)
  expect(canManageMember('owner', 'member', 'owner')).toBe(true)
  expect(canManageMember('admin', 'member', 'admin')).toBe(true)
  expect(canManageMember('admin', 'admin', 'member')).toBe(true)
  expect(canManageMember('admin', 'owner')).toBe(false)
  expect(canManageMember('admin', 'owner', 'member')).toBe(false)
  expect(canManageMember('admin', 'member', 'owner')).toBe(false)
  expect(canManageMember('admin', 'admin', 'owner')).toBe(false)
  expect(canManageMember('member', 'member')).toBe(false)
  expect(canManageMember('member', 'admin')).toBe(false)
  expect(canManageMember('member', 'owner')).toBe(false)
})

test('an admin cannot promote a member to owner', async () => {
  const { org } = await createTestOrg()
  const admin = await testPrisma.user.create({ data: { email: 'admin@x.io', name: 'Admin', passwordHash: 'x', memberships: { create: { organizationId: org.id, role: 'admin' } } } })
  const member = await testPrisma.user.create({ data: { email: 'member@x.io', name: 'Member', passwordHash: 'x', memberships: { create: { organizationId: org.id, role: 'member' } } } })
  await expect(updateMemberRole(org.id, member.id, 'owner', { userId: admin.id, role: 'admin' })).rejects.toMatchObject({ code: 'forbidden' })
  const membership = await testPrisma.membership.findUniqueOrThrow({ where: { userId_organizationId: { userId: member.id, organizationId: org.id } } })
  expect(membership.role).toBe('member')
})

test('an admin cannot remove an owner', async () => {
  const { org, user } = await createTestOrg()
  const admin = await testPrisma.user.create({ data: { email: 'admin2@x.io', name: 'Admin', passwordHash: 'x', memberships: { create: { organizationId: org.id, role: 'admin' } } } })
  await expect(removeMember(org.id, user.id, { userId: admin.id, role: 'admin' })).rejects.toMatchObject({ code: 'forbidden' })
  expect(await listMembers(org.id)).toHaveLength(2)
})

test('a member can still remove themselves', async () => {
  const { org } = await createTestOrg()
  const member = await testPrisma.user.create({ data: { email: 'leaver@x.io', name: 'Leaver', passwordHash: 'x', memberships: { create: { organizationId: org.id, role: 'member' } } } })
  await removeMember(org.id, member.id, { userId: member.id, role: 'member' })
  expect((await listMembers(org.id)).find((m) => m.userId === member.id)).toBeUndefined()
})
