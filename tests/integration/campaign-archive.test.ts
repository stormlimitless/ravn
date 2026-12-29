import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { archivedEmail, listArchive } from '@/lib/campaigns/archive'
import { GET as emailRoute } from '@/app/archive/[org]/[id]/email/route'

beforeEach(resetDatabase)

async function sent(f: { orgId: string; listId: string; userId: string }, data: Record<string, unknown> = {}) {
  return testPrisma.campaign.create({
    data: {
      organizationId: f.orgId,
      createdById: f.userId,
      listId: f.listId,
      name: 'Issue',
      subject: 'News for {{contact.firstName}}',
      from: 'hello@acme.io',
      html: '<html><head></head><body><p>Hi {{contact.firstName}}</p><a href="{{unsubscribeUrl}}">Unsubscribe</a></body></html>',
      state: 'sent',
      completedAt: new Date('2026-05-01T10:00:00Z'),
      ...data,
    },
  })
}

test('only sent, visible campaigns of an organization with the archive on are public', async () => {
  const f = await createCampaignFixture()
  const { orgId } = f
  const shown = await sent(f)
  await sent(f, { hideFromArchive: true })
  await sent(f, { state: 'draft', completedAt: null })

  expect(await listArchive('acme', 1)).toBeNull()
  await testPrisma.organization.update({ where: { id: orgId }, data: { archiveEnabled: true } })

  const archive = await listArchive('acme', 1)
  expect(archive?.entries.map((e) => e.id)).toEqual([shown.id])
  // Merge tags about the reader render empty instead of leaking a placeholder.
  expect(archive?.entries[0].subject).toBe('News for')
})

test('the email renders for an anonymous reader with the winning subject, behind a sandbox', async () => {
  const f = await createCampaignFixture()
  const { orgId } = f
  await testPrisma.organization.update({ where: { id: orgId }, data: { archiveEnabled: true, postalAddress: 'Acme AS, Oslo' } })
  const campaign = await sent(f, { subject: 'A', testSubjects: ['B'], testPercent: 20, testWinner: 1 })

  const email = await archivedEmail('acme', campaign.id)
  expect(email?.subject).toBe('B')
  expect(email?.html).toContain('<p>Hi </p>')
  expect(email?.html).toContain('Acme AS')

  const res = await emailRoute(new Request('http://x'), { params: Promise.resolve({ org: 'acme', id: campaign.id }) })
  expect(res.status).toBe(200)
  expect(res.headers.get('content-security-policy')).toMatch(/^sandbox /)
  expect(await res.text()).toContain('<base target="_blank">')

  await testPrisma.campaign.update({ where: { id: campaign.id }, data: { hideFromArchive: true } })
  expect((await emailRoute(new Request('http://x'), { params: Promise.resolve({ org: 'acme', id: campaign.id }) })).status).toBe(404)
})
