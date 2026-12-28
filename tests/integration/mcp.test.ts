import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { createApiKey } from '@/lib/auth/api-keys'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { OPERATIONS } from '@/lib/api/openapi'
import { POST } from '@/app/api/mcp/route'

let token: string
let readToken: string
const queue = new MemoryQueue()
setQueue(queue)

async function rpc(method: string, params: unknown = {}, auth = `Bearer ${token}`) {
  const res = await POST(
    new Request('http://localhost/api/mcp', {
      method: 'POST',
      headers: { authorization: auth, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    }),
  )
  return { status: res.status, body: await res.json() }
}

async function call(name: string, args: Record<string, unknown> = {}, auth?: string) {
  const { body } = await rpc('tools/call', { name, arguments: args }, auth)
  const text: string = body.result.content[0].text
  return { isError: body.result.isError === true, text, json: () => JSON.parse(text) }
}

// Parsing a real response with the documented schema keeps the document honest about response shapes.
function documented<T>(name: string, value: T): T {
  const schema = OPERATIONS.find((op) => op.id === name)!.success.schema!
  const result = schema.safeParse(value)
  expect(result.error?.issues ?? []).toEqual([])
  return value
}

beforeEach(async () => {
  await resetDatabase()
  queue.jobs = []
  const { org } = await createTestOrg()
  token = (await createApiKey(org.id, 'all', ['read', 'send', 'write'])).token
  readToken = (await createApiKey(org.id, 'read', ['read'])).token
  await testPrisma.sendingIdentity.create({ data: { organizationId: org.id, type: 'domain', value: 'acme.io', status: 'verified', isDefault: true } })
  await testPrisma.organization.update({ where: { id: org.id }, data: { defaultFrom: 'hello@acme.io' } })
})

test('rejects a missing or invalid key before speaking MCP', async () => {
  const { status, body } = await rpc('tools/list', {}, 'Bearer ravn_live_nope')
  expect(status).toBe(401)
  expect(body).toEqual({ error: { code: 'unauthorized', message: 'Invalid or missing API key.' } })
})

test('initializes and lists one tool per operation', async () => {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  expect(init.body.result.serverInfo.name).toBe('ravn')
  expect(init.body.result.capabilities.tools).toBeDefined()

  const { body } = await rpc('tools/list')
  const tools = body.result.tools as Array<{ name: string; description: string; inputSchema: { type: string; properties: Record<string, unknown> }; annotations: Record<string, boolean> }>
  expect(tools.map((t) => t.name)).toEqual(OPERATIONS.map((op) => op.id))
  const send = tools.find((t) => t.name === 'send_email')!
  expect(send.description).toContain('irreversible')
  expect(send.annotations).toMatchObject({ readOnlyHint: false, openWorldHint: true })
  expect(send.inputSchema.type).toBe('object')
  expect(Object.keys(send.inputSchema.properties)).toEqual(expect.arrayContaining(['to', 'template', 'subject', 'html']))
  expect(tools.find((t) => t.name === 'render_template')!.inputSchema.properties).toHaveProperty('slug')
  expect(tools.find((t) => t.name === 'delete_contact')!.annotations.destructiveHint).toBe(true)
})

test('sends an email and reads it back through the same handlers as the REST API', async () => {
  const sent = await call('send_email', { to: 'a@x.io', subject: 'Hello', html: '<p>hi</p>', tags: ['t'] })
  expect(sent.isError).toBe(false)
  const { id } = documented('send_email', sent.json())
  expect(queue.take('email.send')).toEqual([{ messageId: id }])

  const message = await call('get_message', { id })
  expect(documented('get_message', message.json())).toMatchObject({ id, subject: 'Hello', state: 'queued', events: [] })
  const page = await call('list_messages', { tag: 't', limit: 10 })
  expect(documented('list_messages', page.json()).data).toHaveLength(1)
  expect((await call('list_messages', { tag: 'other' })).json().data).toHaveLength(0)
})

test('errors carry the REST error code and message', async () => {
  const forbidden = await call('send_email', { to: 'a@x.io', subject: 's', html: 'h' }, `Bearer ${readToken}`)
  expect(forbidden.isError).toBe(true)
  expect(forbidden.json()).toEqual({ error: { code: 'forbidden', message: 'This API key does not have the send scope.' } })

  const invalid = await call('upsert_contact', { email: 'nope' })
  expect(invalid.isError).toBe(true)
  expect(invalid.json().error).toMatchObject({ code: 'validation_error', details: [{ path: 'email' }] })

  const missing = await call('get_contact', { id: 'missing' })
  expect(missing.json()).toEqual({ error: { code: 'not_found', message: 'Contact not found.' } })

  const noPath = await call('get_contact', {})
  expect(noPath.json().error.code).toBe('validation_error')

  const unknown = await rpc('tools/call', { name: 'drop_everything', arguments: {} })
  expect(unknown.body.error).toMatchObject({ code: -32602, message: expect.stringContaining('Unknown tool drop_everything') })
})

test('contacts, lists and templates round-trip with documented shapes', async () => {
  const list = await call('create_list', { name: 'News' })
  expect(documented('create_list', list.json()).slug).toBe('news')
  const contact = documented('upsert_contact', (await call('upsert_contact', { email: 'b@x.io', tags: ['vip'], lists: ['news'] })).json())
  expect(documented('list_contacts', (await call('list_contacts', { tag: 'vip' })).json()).data).toHaveLength(1)
  expect(documented('get_contact', (await call('get_contact', { id: contact.id })).json())).toMatchObject({ email: 'b@x.io', lists: [{ slug: 'news', status: 'subscribed' }] })
  expect(documented('list_lists', (await call('list_lists')).json()).data[0]).toMatchObject({ slug: 'news', subscribed: 1 })

  const unsubscribed = await call('unsubscribe_contact', { id: contact.id, list: 'news' })
  expect(documented('unsubscribe_contact', unsubscribed.json()).lists[0].status).toBe('unsubscribed')
  const again = await call('subscribe_to_list', { slug: 'news', email: 'b@x.io' })
  expect(again.json().error.code).toBe('previously_unsubscribed')

  expect(documented('record_event', (await call('record_event', { email: 'b@x.io', name: 'signed_up', properties: { plan: 'pro' } })).json()).name).toBe('signed_up')
  expect(documented('list_events', (await call('list_events', { email: 'b@x.io' })).json()).data).toHaveLength(1)

  documented('create_template', (await call('create_template', { slug: 'welcome', name: 'Welcome', subject: 'Hi {{name}}', html: '<p>Hi {{name}}</p>' })).json())
  documented('list_templates', (await call('list_templates')).json())
  const rendered = await call('render_template', { slug: 'welcome', data: { name: 'Ada' } })
  expect(documented('render_template', rendered.json()).subject).toBe('Hi Ada')

  const deleted = await call('delete_contact', { id: contact.id })
  expect(deleted).toMatchObject({ isError: false, text: 'Deleted.' })

  documented('add_suppression', (await call('add_suppression', { email: 'c@x.io' })).json())
  expect(documented('list_suppressions', (await call('list_suppressions', { search: 'c@' })).json()).data).toHaveLength(1)
  documented('list_identities', (await call('list_identities')).json())
  documented('list_segments', (await call('list_segments')).json())
  documented('list_campaigns', (await call('list_campaigns')).json())
  documented('list_automations', (await call('list_automations')).json())
})
