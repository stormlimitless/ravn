import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { FakeSesSender } from '../helpers/fake-ses'
import { MemoryQueue } from '@/lib/queue/memory'
import { createMessage, SendError } from '@/lib/email/send'
import { createTemplate } from '@/lib/email/templates'
import { addSuppression } from '@/lib/email/suppression'
import { handleEmailSend } from '@/worker/handlers/email-send'

let orgId: string
let queue: MemoryQueue
let ses: FakeSesSender
const deps = () => ({ getSender: async () => ({ sender: ses, configurationSetName: 'ravn-acme' }) })

beforeEach(async () => {
  await resetDatabase()
  const { org } = await createTestOrg()
  orgId = org.id
  queue = new MemoryQueue()
  ses = new FakeSesSender()
  await testPrisma.sendingIdentity.create({ data: { organizationId: orgId, type: 'domain', value: 'acme.io', status: 'verified', isDefault: true } })
  await testPrisma.organization.update({ where: { id: orgId }, data: { defaultFrom: 'hello@acme.io', defaultFromName: 'Acme' } })
  await createTemplate(orgId, { slug: 'welcome', name: 'Welcome', subject: 'Hi {{name}}', html: '<p>Hi {{name}}</p>' })
})

test('templated send is rendered, queued, and sent by the worker', async () => {
  const result = await createMessage(orgId, { to: ['a@x.io'], template: 'welcome', data: { name: 'Ola' }, tags: ['t1'], metadata: { k: 1 } }, { queue })
  expect(result.state).toBe('queued')
  expect(queue.take('email.send')).toEqual([{ messageId: result.id }])
  await handleEmailSend({ messageId: result.id }, deps())
  const message = await testPrisma.message.findUniqueOrThrow({ where: { id: result.id } })
  expect(message.state).toBe('sent')
  expect(message.sesMessageId).toBe('fake-1')
  expect(message.subject).toBe('Hi Ola')
  expect(ses.calls[0]).toMatchObject({ from: 'hello@acme.io', fromName: 'Acme', to: ['a@x.io'], configurationSetName: 'ravn-acme', tags: { ravn_message_id: result.id } })
})

test('raw send with explicit from on verified domain', async () => {
  const result = await createMessage(orgId, { to: ['a@x.io'], from: 'orders@acme.io', subject: 'S', html: '<b>x</b>' }, { queue })
  const message = await testPrisma.message.findUniqueOrThrow({ where: { id: result.id } })
  expect(message.from).toBe('orders@acme.io')
  expect(message.text).toBe('x')
  expect(message.fromName).toBeNull()
})

test('cc and bcc are stored and passed to the sender', async () => {
  const result = await createMessage(orgId, { to: ['a@x.io'], cc: ['c@x.io'], bcc: [], subject: 'S', html: 'h' }, { queue })
  const message = await testPrisma.message.findUniqueOrThrow({ where: { id: result.id } })
  expect(message.cc).toEqual(['c@x.io'])
  expect(message.bcc).toEqual([])
  await handleEmailSend({ messageId: result.id }, deps())
  expect(ses.calls[0]).toMatchObject({ cc: ['c@x.io'], bcc: [] })
})

test('rejects from address that is not a verified identity', async () => {
  await expect(createMessage(orgId, { to: ['a@x.io'], from: 'x@other.io', subject: 'S', html: 'h' }, { queue })).rejects.toMatchObject({ code: 'invalid_from', status: 422 })
})

test('rejects when no verified identity exists', async () => {
  await testPrisma.sendingIdentity.updateMany({ where: { organizationId: orgId }, data: { status: 'pending' } })
  await expect(createMessage(orgId, { to: ['a@x.io'], subject: 'S', html: 'h' }, { queue })).rejects.toMatchObject({ code: 'no_sending_identity' })
})

test('unknown template and render errors', async () => {
  await expect(createMessage(orgId, { to: ['a@x.io'], template: 'nope' }, { queue })).rejects.toMatchObject({ code: 'template_not_found', status: 404 })
  await expect(createMessage(orgId, { to: ['a@x.io'], subject: '{{#if', html: 'h' }, { queue })).rejects.toBeInstanceOf(SendError)
})

test('suppressed recipient is rejected at the API', async () => {
  await addSuppression(orgId, 'a@x.io', 'complaint')
  await expect(createMessage(orgId, { to: ['ok@x.io', 'a@x.io'], subject: 'S', html: 'h' }, { queue })).rejects.toMatchObject({ code: 'recipient_suppressed', details: { suppressed: ['a@x.io'] } })
})

test('suppression added after queueing fails the message in the worker', async () => {
  const result = await createMessage(orgId, { to: ['a@x.io'], subject: 'S', html: 'h' }, { queue })
  await addSuppression(orgId, 'a@x.io', 'hardBounce')
  await handleEmailSend({ messageId: result.id }, deps())
  const message = await testPrisma.message.findUniqueOrThrow({ where: { id: result.id } })
  expect(message.state).toBe('failed')
  expect(message.error).toBe('recipient_suppressed')
  expect(ses.calls).toHaveLength(0)
})

test('idempotency key replays the existing message', async () => {
  const first = await createMessage(orgId, { to: ['a@x.io'], subject: 'S', html: 'h', idempotencyKey: 'k1' }, { queue })
  const second = await createMessage(orgId, { to: ['a@x.io'], subject: 'S', html: 'h', idempotencyKey: 'k1' }, { queue })
  expect(second).toEqual({ id: first.id, state: 'queued', replayed: true })
  expect(await testPrisma.message.count()).toBe(1)
})

test('retryable SES error leaves message queued and rethrows; terminal error fails it', async () => {
  const a = await createMessage(orgId, { to: ['a@x.io'], subject: 'S', html: 'h' }, { queue })
  ses.failNext('TooManyRequestsException', 1, 429)
  await expect(handleEmailSend({ messageId: a.id }, deps())).rejects.toThrow()
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: a.id } })).state).toBe('queued')
  await handleEmailSend({ messageId: a.id }, deps())
  expect((await testPrisma.message.findUniqueOrThrow({ where: { id: a.id } })).state).toBe('sent')

  const b = await createMessage(orgId, { to: ['b@x.io'], subject: 'S', html: 'h' }, { queue })
  ses.failNext('MessageRejected')
  await handleEmailSend({ messageId: b.id }, deps())
  const failed = await testPrisma.message.findUniqueOrThrow({ where: { id: b.id } })
  expect(failed.state).toBe('failed')
  expect(failed.error).toContain('MessageRejected')
})

test('worker ignores messages that are not queued', async () => {
  const a = await createMessage(orgId, { to: ['a@x.io'], subject: 'S', html: 'h' }, { queue })
  await handleEmailSend({ messageId: a.id }, deps())
  await handleEmailSend({ messageId: a.id }, deps())
  expect(ses.calls).toHaveLength(1)
})

test('getSender failure leaves the message queued and does not call SES', async () => {
  const a = await createMessage(orgId, { to: ['a@x.io'], subject: 'S', html: 'h' }, { queue })
  const failingDeps = { getSender: async () => { throw new Error('no credentials') } }
  await expect(handleEmailSend({ messageId: a.id }, failingDeps)).rejects.toThrow('no credentials')
  const message = await testPrisma.message.findUniqueOrThrow({ where: { id: a.id } })
  expect(message.state).toBe('queued')
  expect(message.error).toMatch(/^sender_unavailable:/)
  expect(ses.calls).toHaveLength(0)
  await handleEmailSend({ messageId: a.id }, deps())
  const sent = await testPrisma.message.findUniqueOrThrow({ where: { id: a.id } })
  expect(sent.state).toBe('sent')
  expect(sent.error).toBeNull()
})
