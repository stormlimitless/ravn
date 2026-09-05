import { testPrisma } from './db'
import { createTestOrg } from './org'

export async function createCampaignFixture(opts: { contacts?: number; slug?: string } = {}) {
  const { org, user } = await createTestOrg({ slug: opts.slug ?? 'acme', email: `${opts.slug ?? 'acme'}@example.com` })
  await testPrisma.sendingIdentity.create({ data: { organizationId: org.id, type: 'domain', value: 'acme.io', status: 'verified', isDefault: true } })
  await testPrisma.organization.update({ where: { id: org.id }, data: { defaultFrom: 'hello@acme.io', defaultFromName: 'Acme' } })
  const list = await testPrisma.list.create({ data: { organizationId: org.id, name: 'News', slug: 'news' } })
  const contactIds: string[] = []
  for (let i = 0; i < (opts.contacts ?? 0); i++) {
    const contact = await testPrisma.contact.create({ data: { organizationId: org.id, email: `c${i}@x.io`, firstName: `First${i}`, attributes: { n: i } } })
    await testPrisma.listMembership.create({ data: { organizationId: org.id, contactId: contact.id, listId: list.id } })
    contactIds.push(contact.id)
  }
  return { orgId: org.id, userId: user.id, listId: list.id, listSlug: list.slug, contactIds }
}
