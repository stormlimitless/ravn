import { beforeEach, expect, test } from 'vitest'
import { resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createSession } from '@/lib/auth/session'
import { POST } from '@/app/api/internal/templates/preview/route'

let cookie: string
beforeEach(async () => {
  await resetDatabase()
  const { user } = await createTestOrg()
  cookie = `ravn_session=${(await createSession(user.id)).token}`
})

const call = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request('http://localhost:3000/api/internal/templates/preview', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', cookie, ...headers }, body: JSON.stringify(body) }))

test('renders for a signed in user', async () => {
  const res = await call({ subject: 'Hi {{name}}', html: '<p>{{name}}</p>', data: { name: 'Ola' } })
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ subject: 'Hi Ola', html: '<p>Ola</p>', warnings: [] })
})

test('rejects missing session and foreign origin', async () => {
  expect((await call({ subject: 's', html: 'h' }, { cookie: '' })).status).toBe(401)
  expect((await call({ subject: 's', html: 'h' }, { origin: 'https://evil.com' })).status).toBe(403)
})

test('returns 422 on template syntax error', async () => {
  const res = await call({ subject: '{{#if', html: 'h' })
  expect(res.status).toBe(422)
  expect((await res.json()).error).toContain('subject')
})
