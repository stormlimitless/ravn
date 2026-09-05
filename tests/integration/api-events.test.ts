import { afterEach, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createApiKey } from '@/lib/auth/api-keys'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { GET as listEvents, POST as postEvent } from '@/app/api/v1/events/route'
import { POST as postBatch } from '@/app/api/v1/events/batch/route'

let token: string
let orgId: string
const req = (method: string, path: string, body?: unknown, auth = `Bearer ${token}`) =>
  new Request(`http://localhost${path}`, { method, headers: { 'content-type': 'application/json', authorization: auth }, body: body === undefined ? undefined : JSON.stringify(body) })

beforeEach(async () => {
  await resetDatabase()
  setQueue(new MemoryQueue())
  const { org } = await createTestOrg()
  orgId = org.id
  token = (await createApiKey(orgId, 'test', ['read', 'write'])).token
})
afterEach(() => setQueue(null))

test('records an event (creating the contact), replays on idempotency key, validates input', async () => {
  const created = await postEvent(req('POST', '/api/v1/events', { email: 'Ola@x.io', name: 'order.created', properties: { total: 10 }, idempotencyKey: 'o-1' }))
  expect(created.status).toBe(201)
  const body = await created.json()
  expect(body).toMatchObject({ name: 'order.created', properties: { total: 10 } })
  expect(body.contactId).toBe((await testPrisma.contact.findUniqueOrThrow({ where: { organizationId_email: { organizationId: orgId, email: 'ola@x.io' } } })).id)
  const replay = await postEvent(req('POST', '/api/v1/events', { email: 'ola@x.io', name: 'order.created', idempotencyKey: 'o-1' }))
  expect(replay.status).toBe(200)
  expect((await replay.json()).id).toBe(body.id)
  const bad = await postEvent(req('POST', '/api/v1/events', { email: 'ola@x.io', name: 'Bad Name' }))
  expect(bad.status).toBe(400)
  expect((await bad.json()).error.code).toBe('validation_error')
  expect((await postEvent(req('POST', '/api/v1/events', { email: 'a@x.io', name: 'ok' }, 'Bearer nope'))).status).toBe(401)
})

test('batch reports per-item results; list filters and paginates within the organization', async () => {
  const batch = await postBatch(req('POST', '/api/v1/events/batch', { events: [{ email: 'a@x.io', name: 'login' }, { email: 'nope', name: 'login' }, { email: 'b@x.io', name: 'order.created' }] }))
  expect(batch.status).toBe(200)
  const { results } = await batch.json()
  expect(results).toHaveLength(3)
  expect(results[0].id).toBeDefined()
  expect(results[1].error.code).toBe('validation_error')
  expect(results[2].name).toBe('order.created')
  expect((await postBatch(req('POST', '/api/v1/events/batch', { events: [] }))).status).toBe(400)

  const byName = await (await listEvents(req('GET', '/api/v1/events?name=login'))).json()
  expect(byName.data.map((e: { email: string }) => e.email)).toEqual(['a@x.io'])
  expect((await (await listEvents(req('GET', '/api/v1/events?email=B@x.io'))).json()).data).toHaveLength(1)
  const page = await (await listEvents(req('GET', '/api/v1/events?limit=1'))).json()
  expect(page.data).toHaveLength(1)
  expect(page.nextCursor).not.toBeNull()
  expect((await (await listEvents(req('GET', `/api/v1/events?limit=1&cursor=${page.nextCursor}`))).json()).data).toHaveLength(1)
  expect((await listEvents(req('GET', '/api/v1/events?since=not-a-date'))).status).toBe(400)
  const other = await createTestOrg({ slug: 'other', email: 'o@example.com' })
  const otherToken = (await createApiKey(other.org.id, 'k', ['read'])).token
  expect((await (await listEvents(req('GET', '/api/v1/events', undefined, `Bearer ${otherToken}`))).json()).data).toEqual([])
})
