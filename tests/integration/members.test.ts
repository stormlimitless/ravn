import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { listMembers, removeMember, updateMemberRole, updateOrganization } from '@/lib/auth/members'

beforeEach(resetDatabase)

test('members can be listed, promoted and removed, but not the last owner', async () => {
  const { org, user } = await createTestOrg()
  const other = await testPrisma.user.create({ data: { email: 'b@x.io', name: 'B', passwordHash: 'x', memberships: { create: { organizationId: org.id, role: 'member' } } } })
  expect((await listMembers(org.id)).map((m) => m.role)).toEqual(['owner', 'member'])
  await updateMemberRole(org.id, other.id, 'admin')
  await expect(removeMember(org.id, user.id)).rejects.toMatchObject({ code: 'last_owner' })
  await updateMemberRole(org.id, other.id, 'owner')
  await removeMember(org.id, user.id)
  expect(await listMembers(org.id)).toHaveLength(1)
})

test('updateOrganization stores default from', async () => {
  const { org } = await createTestOrg()
  await updateOrganization(org.id, { name: 'Acme Inc', defaultFrom: 'hello@acme.io', defaultFromName: 'Acme' })
  const updated = await testPrisma.organization.findUniqueOrThrow({ where: { id: org.id } })
  expect(updated).toMatchObject({ name: 'Acme Inc', defaultFrom: 'hello@acme.io', defaultFromName: 'Acme' })
})
