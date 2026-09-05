import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { createApiKey } from '@/lib/auth/api-keys'
import { GET as listCampaigns } from '@/app/api/v1/campaigns/route'
import { GET as getCampaign } from '@/app/api/v1/campaigns/[id]/route'
import { GET as listEmails } from '@/app/api/v1/emails/route'

let f: Awaited<ReturnType<typeof createCampaignFixture>>
let token: string
const get = (path: string) => new Request(`http://localhost${path}`, { headers: { authorization: `Bearer ${token}` } })

beforeEach(async () => {
  await resetDatabase()
  f = await createCampaignFixture()
  token = (await createApiKey(f.orgId, 'test', ['read'])).token
})

test('lists and reads campaigns with stats and rates; filters emails by campaign', async () => {
  const a = await testPrisma.campaign.create({ data: { organizationId: f.orgId, name: 'A', subject: 's', from: 'hello@acme.io', listId: f.listId, html: 'h', state: 'sent', recipientCount: 2, createdById: f.userId } })
  const b = await testPrisma.campaign.create({ data: { organizationId: f.orgId, name: 'B', subject: 's', from: 'hello@acme.io', listId: f.listId, html: 'h', createdById: f.userId } })
  await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['a@x.io'], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', state: 'delivered', campaignId: a.id, events: { create: { type: 'open', payload: {}, occurredAt: new Date() } } } })
  await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['b@x.io'], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', state: 'bounced', campaignId: a.id } })
  await testPrisma.message.create({ data: { organizationId: f.orgId, to: ['c@x.io'], from: 'hello@acme.io', subject: 's', html: 'h', text: 't', state: 'sent' } })

  const list = await (await listCampaigns(get('/api/v1/campaigns'))).json()
  expect(list.data.map((c: { id: string }) => c.id)).toEqual([b.id, a.id])
  expect(list.data[1]).toMatchObject({ name: 'A', state: 'sent', recipientCount: 2, stats: { sent: 2, delivered: 1, opened: 1, bounced: 1, rates: { delivered: 0.5, opened: 0.5, bounced: 0.5 } } })
  expect(list.data[0].stats.sent).toBe(0)
  const page = await (await listCampaigns(get('/api/v1/campaigns?limit=1'))).json()
  expect(page.data).toHaveLength(1)
  expect(page.nextCursor).toBe(b.id)

  const detail = await getCampaign(get(`/api/v1/campaigns/${a.id}`), { params: Promise.resolve({ id: a.id }) })
  expect(detail.status).toBe(200)
  expect((await detail.json()).stats.rates.opened).toBe(0.5)
  expect((await getCampaign(get('/api/v1/campaigns/missing'), { params: Promise.resolve({ id: 'missing' }) })).status).toBe(404)

  const emails = await (await listEmails(get(`/api/v1/emails?campaign=${a.id}`))).json()
  expect(emails.data).toHaveLength(2)
  expect(emails.data[0].campaignId).toBe(a.id)
  expect((await (await listEmails(get('/api/v1/emails'))).json()).data).toHaveLength(3)

  const other = await createCampaignFixture({ slug: 'other' })
  const otherToken = (await createApiKey(other.orgId, 'k', ['read'])).token
  const foreign = await getCampaign(new Request(`http://localhost/api/v1/campaigns/${a.id}`, { headers: { authorization: `Bearer ${otherToken}` } }), { params: Promise.resolve({ id: a.id }) })
  expect(foreign.status).toBe(404)
})
