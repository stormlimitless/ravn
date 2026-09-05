import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createApiKey } from '@/lib/auth/api-keys'
import { GET as list, POST as add } from '@/app/api/v1/suppressions/route'
import { DELETE as remove } from '@/app/api/v1/suppressions/[email]/route'
import { GET as identities } from '@/app/api/v1/identities/route'

let token: string
let orgId: string
const req = (path: string, method = 'GET', body?: unknown) =>
  new Request(`http://localhost${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })

beforeEach(async () => {
  await resetDatabase()
  const { org } = await createTestOrg()
  orgId = org.id
  token = (await createApiKey(org.id, 'k', ['read', 'write'])).token
})

test('suppression add, list, delete', async () => {
  expect((await add(req('/api/v1/suppressions', 'POST', { email: 'A@x.io' }))).status).toBe(201)
  expect((await add(req('/api/v1/suppressions', 'POST', { email: 'b@x.io', reason: 'complaint' }))).status).toBe(201)
  expect((await add(req('/api/v1/suppressions', 'POST', { email: 'nope' }))).status).toBe(400)
  const page = await (await list(req('/api/v1/suppressions?limit=1'))).json()
  expect(page.data).toHaveLength(1)
  expect(page.nextCursor).not.toBeNull()
  expect((await remove(req('/api/v1/suppressions/a%40x.io', 'DELETE'), { params: Promise.resolve({ email: 'a@x.io' }) })).status).toBe(204)
  expect((await remove(req('/api/v1/suppressions/a%40x.io', 'DELETE'), { params: Promise.resolve({ email: 'a@x.io' }) })).status).toBe(404)
})

test('identities are read only and listed', async () => {
  await testPrisma.sendingIdentity.create({ data: { organizationId: orgId, type: 'domain', value: 'acme.io', status: 'verified', dkimTokens: ['a', 'b', 'c'] } })
  const res = await identities(req('/api/v1/identities'))
  expect((await res.json()).data).toMatchObject([{ type: 'domain', value: 'acme.io', status: 'verified' }])
})
