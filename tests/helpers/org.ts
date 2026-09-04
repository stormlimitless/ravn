import { testPrisma } from './db'
import { hashPassword } from '@/lib/auth/password'

export async function createTestOrg(overrides: { slug?: string; email?: string } = {}) {
  const slug = overrides.slug ?? 'acme'
  const org = await testPrisma.organization.create({ data: { name: slug, slug } })
  const user = await testPrisma.user.create({
    data: {
      email: overrides.email ?? `${slug}@example.com`,
      name: 'Owner',
      passwordHash: await hashPassword('password123'),
      memberships: { create: { organizationId: org.id, role: 'owner' } },
    },
  })
  return { org, user }
}
