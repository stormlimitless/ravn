import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createApiKey } from '@/lib/auth/api-keys'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { POST as postEmail, GET as listEmails } from '@/app/api/v1/emails/route'
import { POST as postBatch } from '@/app/api/v1/emails/batch/route'
import { GET as getEmail } from '@/app/api/v1/emails/[id]/route'
import { checkRateLimit } from '@/lib/api/rate-limit'

let token: string
let orgId: string
let apiKeyId: string
const queue = new MemoryQueue()
setQueue(queue)

const post = (path: string, body: unknown, auth = `Bearer ${token}`) =>
  new Request(`http://localhost${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: auth }, body: JSON.stringify(body) })
const get = (path: string) => new Request(`http://localhost${path}`, { headers: { authorization: `Bearer ${token}` } })

beforeEach(async () => {
  await resetDatabase()
  queue.jobs = []
  const { org } = await createTestOrg()
  orgId = org.id
  const key = await createApiKey(orgId, 'test', ['read', 'send'])
  token = key.token
  apiKeyId = key.id
  await testPrisma.sendingIdentity.create({ data: { organizationId: orgId, type: 'domain', value: 'acme.io', status: 'verified', isDefault: true } })
  await testPrisma.organization.update({ where: { id: orgId }, data: { defaultFrom: 'hello@acme.io' } })
})

test('rejects missing or bad auth', async () => {
  const res = await postEmail(post('/api/v1/emails', { to: 'a@x.io', subject: 's', html: 'h' }, 'Bearer nope'))
  expect(res.status).toBe(401)
  expect(await res.json()).toEqual({ error: { code: 'unauthorized', message: 'Invalid or missing API key.' } })
})

test('sends an email and reads it back', async () => {
  const res = await postEmail(post('/api/v1/emails', { to: 'a@x.io', subject: 'Hello', html: '<p>hi</p>', tags: ['t'] }))
  expect(res.status).toBe(202)
  const body = await res.json()
  expect(body).toMatchObject({ state: 'queued' })
  expect(queue.take('email.send')).toEqual([{ messageId: body.id }])

  const detail = await getEmail(get(`/api/v1/emails/${body.id}`), { params: Promise.resolve({ id: body.id }) })
  expect(detail.status).toBe(200)
  const json = await detail.json()
  expect(json).toMatchObject({ id: body.id, to: ['a@x.io'], subject: 'Hello', state: 'queued', events: [] })
  expect(json.html).toBeUndefined()

  const list = await listEmails(get('/api/v1/emails?tag=t'))
  expect((await list.json()).data).toHaveLength(1)
  const empty = await listEmails(get('/api/v1/emails?state=sent'))
  expect((await empty.json()).data).toHaveLength(0)
})

test('validation and domain errors use the error shape', async () => {
  const bad = await postEmail(post('/api/v1/emails', { to: 'nope' }))
  expect(bad.status).toBe(400)
  expect((await bad.json()).error.code).toBe('validation_error')
  const from = await postEmail(post('/api/v1/emails', { to: 'a@x.io', from: 'x@other.io', subject: 's', html: 'h' }))
  expect(from.status).toBe(422)
  expect((await from.json()).error.code).toBe('invalid_from')
  const notJson = await postEmail(new Request('http://localhost/api/v1/emails', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: '{' }))
  expect(notJson.status).toBe(400)
})

test('idempotent replay returns 200', async () => {
  const first = await postEmail(post('/api/v1/emails', { to: 'a@x.io', subject: 's', html: 'h', idempotencyKey: 'k' }))
  const second = await postEmail(post('/api/v1/emails', { to: 'a@x.io', subject: 's', html: 'h', idempotencyKey: 'k' }))
  expect(first.status).toBe(202)
  expect(second.status).toBe(200)
  expect((await second.json()).id).toBe((await first.json()).id)
})

test('records the event on each recipient, once per message', async () => {
  const body = { to: ['A@x.io', 'b@x.io'], subject: 's', html: 'h', idempotencyKey: 'k', event: { name: 'order_accepted_buyer', properties: { OrderNumber: 'ORD-1' } } }
  const first = await postEmail(post('/api/v1/emails', body))
  expect(first.status).toBe(202)
  await postEmail(post('/api/v1/emails', body))

  const events = await testPrisma.event.findMany({ include: { contact: { select: { email: true } } }, orderBy: { contact: { email: 'asc' } } })
  expect(events.map((e) => [e.contact.email, e.name, e.properties])).toEqual([
    ['a@x.io', 'order_accepted_buyer', { OrderNumber: 'ORD-1' }],
    ['b@x.io', 'order_accepted_buyer', { OrderNumber: 'ORD-1' }],
  ])

  const bad = await postEmail(post('/api/v1/emails', { to: 'a@x.io', subject: 's', html: 'h', event: { name: 'Order Accepted' } }))
  expect(bad.status).toBe(400)
})

test('batch queues valid items and reports per-item errors', async () => {
  const res = await postBatch(post('/api/v1/emails/batch', { messages: [{ to: 'a@x.io', subject: 's', html: 'h' }, { to: 'bad' }, { to: 'b@x.io', from: 'x@other.io', subject: 's', html: 'h' }] }))
  expect(res.status).toBe(200)
  const { results } = await res.json()
  expect(results).toHaveLength(3)
  expect(results[0].id).toBeDefined()
  expect(results[1].error.code).toBe('validation_error')
  expect(results[2].error.code).toBe('invalid_from')
  expect(queue.take('email.send')).toHaveLength(1)
  const tooMany = await postBatch(post('/api/v1/emails/batch', { messages: Array.from({ length: 101 }, () => ({ to: 'a@x.io', subject: 's', html: 'h' })) }))
  expect(tooMany.status).toBe(400)
})

test('other organizations cannot read the message', async () => {
  const res = await postEmail(post('/api/v1/emails', { to: 'a@x.io', subject: 's', html: 'h' }))
  const { id } = await res.json()
  const other = await createTestOrg({ slug: 'other', email: 'o@example.com' })
  const otherKey = await createApiKey(other.org.id, 'k', ['read'])
  const detail = await getEmail(new Request(`http://localhost/api/v1/emails/${id}`, { headers: { authorization: `Bearer ${otherKey.token}` } }), { params: Promise.resolve({ id }) })
  expect(detail.status).toBe(404)
})

test('rate limit blocks after the limit and returns 429 from the route', async () => {
  const now = new Date('2026-09-04T10:00:30Z')
  for (let i = 0; i < 3; i++) expect((await checkRateLimit(apiKeyId, 3, now)).allowed).toBe(true)
  const blocked = await checkRateLimit(apiKeyId, 3, now)
  expect(blocked.allowed).toBe(false)
  expect(blocked.retryAfterSeconds).toBe(30)
  try {
    process.env.RAVN_RATE_LIMIT_PER_MINUTE = '1'
    await postEmail(post('/api/v1/emails', { to: 'a@x.io', subject: 's', html: 'h' }))
    const res = await postEmail(post('/api/v1/emails', { to: 'a@x.io', subject: 's', html: 'h' }))
    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toMatch(/^\d+$/)
    expect((await res.json()).error.code).toBe('rate_limited')
  } finally {
    delete process.env.RAVN_RATE_LIMIT_PER_MINUTE
  }
})

test('lists messages with cursor pagination scoped to the organization', async () => {
  const ids: string[] = []
  for (let i = 0; i < 3; i++) {
    const res = await postEmail(post('/api/v1/emails', { to: 'a@x.io', subject: `s${i}`, html: 'h' }))
    ids.push((await res.json()).id)
  }

  const firstPage = await listEmails(get('/api/v1/emails?limit=2'))
  const firstBody = await firstPage.json()
  expect(firstBody.data).toHaveLength(2)
  expect(firstBody.nextCursor).not.toBeNull()

  const secondPage = await listEmails(get(`/api/v1/emails?limit=2&cursor=${firstBody.nextCursor}`))
  const secondBody = await secondPage.json()
  expect(secondBody.data).toHaveLength(1)
  expect(secondBody.nextCursor).toBeNull()

  const seenIds = [...firstBody.data, ...secondBody.data].map((m: { id: string }) => m.id)
  expect(new Set(seenIds).size).toBe(3)
  expect(seenIds.sort()).toEqual([...ids].sort())

  const other = await createTestOrg({ slug: 'other-cursor', email: 'oc@example.com' })
  const otherKey = await createApiKey(other.org.id, 'k', ['send'])
  await testPrisma.sendingIdentity.create({ data: { organizationId: other.org.id, type: 'domain', value: 'other.io', status: 'verified', isDefault: true } })
  await testPrisma.organization.update({ where: { id: other.org.id }, data: { defaultFrom: 'hello@other.io' } })
  const otherRes = await postEmail(post('/api/v1/emails', { to: 'a@x.io', subject: 's', html: 'h' }, `Bearer ${otherKey.token}`))
  const otherId = (await otherRes.json()).id

  const crossOrg = await listEmails(get(`/api/v1/emails?cursor=${otherId}`))
  expect((await crossOrg.json()).data).toEqual([])
})
