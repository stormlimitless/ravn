import { beforeEach, expect, test } from 'vitest'
import { resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createApiKey } from '@/lib/auth/api-keys'
import { GET as list, POST as create } from '@/app/api/v1/templates/route'
import { GET as getOne, PUT as update, DELETE as remove } from '@/app/api/v1/templates/[slug]/route'
import { POST as render } from '@/app/api/v1/templates/[slug]/render/route'

let token: string
const req = (path: string, method = 'GET', body?: unknown) =>
  new Request(`http://localhost${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
const p = (slug: string) => ({ params: Promise.resolve({ slug }) })

beforeEach(async () => {
  await resetDatabase()
  const { org } = await createTestOrg()
  token = (await createApiKey(org.id, 'k', ['read', 'write'])).token
})

test('template crud and render through the API', async () => {
  const created = await create(req('/api/v1/templates', 'POST', { slug: 'welcome', name: 'Welcome', subject: 'Hi {{name}}', html: '<p>Hi {{name}}</p>' }))
  expect(created.status).toBe(201)
  expect((await created.json()).version).toBe(1)
  expect((await create(req('/api/v1/templates', 'POST', { slug: 'welcome', name: 'x', subject: 's', html: 'h' }))).status).toBe(409)
  expect((await create(req('/api/v1/templates', 'POST', { slug: 'Bad', name: 'x', subject: 's', html: 'h' }))).status).toBe(400)

  const updated = await update(req('/api/v1/templates/welcome', 'PUT', { name: 'Welcome', subject: 'Hello {{name}}', html: '<p>x</p>' }), p('welcome'))
  expect((await updated.json()).version).toBe(2)
  expect((await (await getOne(req('/api/v1/templates/welcome'), p('welcome'))).json()).subject).toBe('Hello {{name}}')
  expect((await (await list(req('/api/v1/templates'))).json()).data).toHaveLength(1)

  const rendered = await render(req('/api/v1/templates/welcome/render', 'POST', { data: {} }), p('welcome'))
  expect(await rendered.json()).toMatchObject({ subject: 'Hello', warnings: ['Unresolved variable "name" in subject'] })
  expect((await render(req('/api/v1/templates/nope/render', 'POST', { data: {} }), p('nope'))).status).toBe(404)

  const renderedNoBody = await render(req('/api/v1/templates/welcome/render', 'POST'), p('welcome'))
  expect(renderedNoBody.status).toBe(200)

  expect((await remove(req('/api/v1/templates/welcome', 'DELETE'), p('welcome'))).status).toBe(204)
  expect((await getOne(req('/api/v1/templates/welcome'), p('welcome'))).status).toBe(404)
})

test('render returns 422 for a template with broken syntax', async () => {
  await create(req('/api/v1/templates', 'POST', { slug: 'broken', name: 'Broken', subject: 'Hi', html: '{{#if broken}}' }))
  const res = await render(req('/api/v1/templates/broken/render', 'POST', { data: {} }), p('broken'))
  expect(res.status).toBe(422)
  const body = await res.json()
  expect(body.error.code).toBe('template_render_error')
  expect(body.error.details.field).toBe('html')
})
