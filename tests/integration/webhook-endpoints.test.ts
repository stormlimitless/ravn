import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createCampaignFixture } from '../helpers/campaign'
import {
  createEndpoint,
  deleteEndpoint,
  getEndpoint,
  listEndpoints,
  rotateSecret,
  setEndpointState,
  updateEndpoint,
  WebhookError,
  SECRET_PREFIX,
} from '@/lib/webhooks/endpoints'

beforeEach(resetDatabase)

const input = { url: 'https://example.test/hook', description: 'Orders', events: ['message.bounce' as const] }

test('creates an endpoint with a generated secret and returns it once', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'wh-a' })
  const { endpoint, secret } = await createEndpoint(f.orgId, input)
  expect(secret.startsWith(SECRET_PREFIX)).toBe(true)
  expect(secret.length).toBeGreaterThan(SECRET_PREFIX.length + 20)
  expect(endpoint.secret).toBe(secret)
  expect(endpoint.state).toBe('active')
  expect(endpoint.events).toEqual(['message.bounce'])
})

test('updates the url, description and events without touching the secret', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'wh-b' })
  const { endpoint, secret } = await createEndpoint(f.orgId, input)
  const updated = await updateEndpoint(f.orgId, endpoint.id, { url: 'https://example.test/other', description: null, events: ['message.delivery', 'campaign.sent'] })
  expect(updated.url).toBe('https://example.test/other')
  expect(updated.description).toBeNull()
  expect(updated.events).toEqual(['message.delivery', 'campaign.sent'])
  expect(updated.secret).toBe(secret)
})

test('rotating replaces the secret', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'wh-c' })
  const { endpoint, secret } = await createEndpoint(f.orgId, input)
  const next = await rotateSecret(f.orgId, endpoint.id)
  expect(next).not.toBe(secret)
  expect((await getEndpoint(f.orgId, endpoint.id))!.secret).toBe(next)
})

test('enabling a disabled endpoint clears its failure bookkeeping', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'wh-d' })
  const { endpoint } = await createEndpoint(f.orgId, input)
  await testPrisma.webhookEndpoint.update({ where: { id: endpoint.id }, data: { state: 'disabled', failureCount: 20, lastError: 'boom', disabledAt: new Date() } })
  const enabled = await setEndpointState(f.orgId, endpoint.id, 'active')
  expect(enabled.state).toBe('active')
  expect(enabled.failureCount).toBe(0)
  expect(enabled.lastError).toBeNull()
  expect(enabled.disabledAt).toBeNull()
})

test('lists, paginates and refuses another organization', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'wh-e' })
  const other = await createCampaignFixture({ contacts: 0, slug: 'wh-f' })
  for (let i = 0; i < 3; i++) await createEndpoint(f.orgId, { ...input, url: `https://example.test/${i}` })
  const page = await listEndpoints(f.orgId, { limit: 2 })
  expect(page.items).toHaveLength(2)
  expect((await listEndpoints(f.orgId, { limit: 2, cursor: page.nextCursor! })).items).toHaveLength(1)
  expect((await listEndpoints(other.orgId)).items).toEqual([])

  const mine = page.items[0]
  expect(await getEndpoint(other.orgId, mine.id)).toBeNull()
  await expect(updateEndpoint(other.orgId, mine.id, input)).rejects.toBeInstanceOf(WebhookError)
  await expect(rotateSecret(other.orgId, mine.id)).rejects.toBeInstanceOf(WebhookError)
  await expect(setEndpointState(other.orgId, mine.id, 'disabled')).rejects.toBeInstanceOf(WebhookError)
  await expect(deleteEndpoint(other.orgId, mine.id)).rejects.toBeInstanceOf(WebhookError)
  expect(await getEndpoint(f.orgId, mine.id)).not.toBeNull()
})

test('deleting removes the endpoint and its deliveries', async () => {
  const f = await createCampaignFixture({ contacts: 0, slug: 'wh-g' })
  const { endpoint } = await createEndpoint(f.orgId, input)
  await testPrisma.webhookDelivery.create({ data: { organizationId: f.orgId, endpointId: endpoint.id, eventType: 'message.bounce', payload: {} } })
  await deleteEndpoint(f.orgId, endpoint.id)
  expect(await getEndpoint(f.orgId, endpoint.id)).toBeNull()
  expect(await testPrisma.webhookDelivery.count({ where: { endpointId: endpoint.id } })).toBe(0)
})
