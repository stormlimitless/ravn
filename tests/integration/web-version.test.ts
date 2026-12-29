import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { webVersionUrl } from '@/lib/campaigns/content'
import { GET } from '@/app/w/[token]/route'

beforeEach(resetDatabase)

const open = (url: string) => GET(new Request(url), { params: Promise.resolve({ token: url.split('/w/')[1] }) })

test('a recipient sees their own copy, with the subject variant and merge tags they were sent', async () => {
  const f = await createCampaignFixture({ contacts: 2 })
  const campaign = await testPrisma.campaign.create({
    data: {
      organizationId: f.orgId,
      createdById: f.userId,
      listId: f.listId,
      name: 'Issue',
      subject: 'A',
      testSubjects: ['B'],
      testPercent: 50,
      from: 'hello@acme.io',
      html: '<html><head></head><body><p>Hi {{contact.firstName}}</p></body></html>',
      state: 'sent',
    },
  })
  await testPrisma.campaignRecipient.create({ data: { organizationId: f.orgId, campaignId: campaign.id, contactId: f.contactIds[0], variant: 1 } })

  const res = await open(webVersionUrl(campaign.id, f.contactIds[0]))
  expect(res.status).toBe(200)
  expect(res.headers.get('content-security-policy')).toMatch(/^sandbox /)
  const html = await res.text()
  expect(html).toContain('Hi First0')
  // The unsubscribe footer the send adds is there too, pointing at this contact's own link.
  expect(html).toMatch(/href="http[^"]+\/u\/[A-Za-z0-9_-]+"/)

  // Not a recipient of this campaign, or a token that was tampered with: nothing to show.
  expect((await open(webVersionUrl(campaign.id, f.contactIds[1]))).status).toBe(404)
  expect((await open(`${webVersionUrl(campaign.id, f.contactIds[0])}x`)).status).toBe(404)
})
