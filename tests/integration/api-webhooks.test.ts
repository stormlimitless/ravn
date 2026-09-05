import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import { createApiKey } from '@/lib/auth/api-keys'
import { createEndpoint } from '@/lib/webhooks/endpoints'
import { GET as listEndpointsRoute } from '@/app/api/v1/webhooks/route'
import { GET as getEndpointRoute } from '@/app/api/v1/webhooks/[id]/route'
import { GET as listDeliveriesRoute } from '@/app/api/v1/webhooks/[id]/deliveries/route'

beforeEach(resetDatabase)

function req(token: string, url: string) {
  return new Request(url, { headers: { authorization: `Bearer ${token}` } })
}

test('lists endpoints without ever exposing the secret', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'apiwh-a' })
  const { token } = await createApiKey(f.orgId, 'k', ['read'])
  const { endpoint } = await createEndpoint(f.orgId, { url: 'https://a.test/h', description: 'Orders', events: ['message.bounce'] })

  const res = await listEndpointsRoute(req(token, 'http://t/api/v1/webhooks'))
  expect(res.status).toBe(200)
  const body = await res.json()
  expect(body.data).toHaveLength(1)
  expect(body.data[0].id).toBe(endpoint.id)
  expect(body.data[0].events).toEqual(['message.bounce'])
  expect(JSON.stringify(body)).not.toContain('whsec_')
  expect(body.data[0].secret).toBeUndefined()
})

test('reads one endpoint and 404s on a foreign or missing id', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'apiwh-b' })
  const other = await createCampaignFixture({ contacts: 0, slug: 'apiwh-c' })
  const { token } = await createApiKey(f.orgId, 'k', ['read'])
  const { endpoint } = await createEndpoint(other.orgId, { url: 'https://a.test/h', description: null, events: ['message.bounce'] })

  const missing = await getEndpointRoute(req(token, 'http://t/api/v1/webhooks/nope'), { params: Promise.resolve({ id: 'nope' }) })
  expect(missing.status).toBe(404)

  const foreign = await getEndpointRoute(req(token, `http://t/api/v1/webhooks/${endpoint.id}`), { params: Promise.resolve({ id: endpoint.id }) })
  expect(foreign.status).toBe(404)

  // Without this the detail route's success path is never exercised, so its secret omission is unproven.
  const { endpoint: mine } = await createEndpoint(f.orgId, { url: 'https://mine.test/h', description: 'Mine', events: ['message.bounce'] })
  const ok = await getEndpointRoute(req(token, `http://t/api/v1/webhooks/${mine.id}`), { params: Promise.resolve({ id: mine.id }) })
  expect(ok.status).toBe(200)
  const body = await ok.json()
  expect(body.id).toBe(mine.id)
  expect(body.url).toBe('https://mine.test/h')
  expect(body.secret).toBeUndefined()
  expect(JSON.stringify(body)).not.toContain('whsec_')
})

test('lists deliveries, filters by state and 404s for a foreign endpoint', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'apiwh-d' })
  const { token } = await createApiKey(f.orgId, 'k', ['read'])
  const { endpoint } = await createEndpoint(f.orgId, { url: 'https://a.test/h', description: null, events: ['message.bounce'] })
  await testPrisma.webhookDelivery.create({ data: { organizationId: f.orgId, endpointId: endpoint.id, eventType: 'message.bounce', payload: {}, state: 'delivered' } })
  await testPrisma.webhookDelivery.create({ data: { organizationId: f.orgId, endpointId: endpoint.id, eventType: 'message.bounce', payload: {}, state: 'failed' } })

  const all = await listDeliveriesRoute(req(token, `http://t/api/v1/webhooks/${endpoint.id}/deliveries`), { params: Promise.resolve({ id: endpoint.id }) })
  expect((await all.json()).data).toHaveLength(2)

  const failed = await listDeliveriesRoute(req(token, `http://t/api/v1/webhooks/${endpoint.id}/deliveries?state=failed`), { params: Promise.resolve({ id: endpoint.id }) })
  const body = await failed.json()
  expect(body.data).toHaveLength(1)
  expect(body.data[0].state).toBe('failed')
  expect(body.data[0].payload).toBeUndefined()

  // A foreign endpoint must 404 rather than return an empty list, or a caller could probe for its existence.
  const other = await createCampaignFixture({ contacts: 0, slug: 'apiwh-f' })
  const { endpoint: theirs } = await createEndpoint(other.orgId, { url: 'https://b.test/h', description: null, events: ['message.bounce'] })
  await testPrisma.webhookDelivery.create({ data: { organizationId: other.orgId, endpointId: theirs.id, eventType: 'message.bounce', payload: {}, state: 'delivered' } })
  const foreign = await listDeliveriesRoute(req(token, `http://t/api/v1/webhooks/${theirs.id}/deliveries`), { params: Promise.resolve({ id: theirs.id }) })
  expect(foreign.status).toBe(404)
})

// Prisma ignores the where clause when it resolves a cursor, so a cursor from a sibling endpoint of the same
// organization would pass an organization-only ownership check and then anchor this page at the wrong offset.
test('a cursor from another endpoint of the same organization returns an empty page', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'apiwh-cursor' })
  const { token } = await createApiKey(f.orgId, 'k', ['read'])
  const { endpoint: mine } = await createEndpoint(f.orgId, { url: 'https://a.test/h', description: null, events: ['message.bounce'] })
  const { endpoint: sibling } = await createEndpoint(f.orgId, { url: 'https://b.test/h', description: null, events: ['message.bounce'] })
  for (let i = 0; i < 3; i++) {
    await testPrisma.webhookDelivery.create({ data: { organizationId: f.orgId, endpointId: mine.id, eventType: 'message.bounce', payload: {}, state: 'delivered' } })
  }
  const foreignCursor = await testPrisma.webhookDelivery.create({
    data: { organizationId: f.orgId, endpointId: sibling.id, eventType: 'message.bounce', payload: {}, state: 'delivered' },
  })

  const res = await listDeliveriesRoute(req(token, `http://t/api/v1/webhooks/${mine.id}/deliveries?cursor=${foreignCursor.id}`), { params: Promise.resolve({ id: mine.id }) })
  expect(res.status).toBe(200)
  const body = await res.json()
  expect(body.data).toEqual([])
  expect(body.nextCursor).toBeNull()
})

test('a key without the read scope is refused', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'apiwh-e' })
  const { token } = await createApiKey(f.orgId, 'k', ['send'])
  expect((await listEndpointsRoute(req(token, 'http://t/api/v1/webhooks'))).status).toBe(403)
})
