import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'

beforeEach(resetDatabase)

test('organization with message and event round-trips', async () => {
  const org = await testPrisma.organization.create({ data: { name: 'Acme', slug: 'acme' } })
  const message = await testPrisma.message.create({
    data: {
      organizationId: org.id,
      to: ['a@example.com'],
      from: 'no-reply@acme.test',
      subject: 'Hi',
      html: '<p>Hi</p>',
      text: 'Hi',
      events: { create: { type: 'delivery', payload: {}, occurredAt: new Date() } },
    },
    include: { events: true },
  })
  expect(message.state).toBe('queued')
  expect(message.events).toHaveLength(1)
})

test('idempotency key is unique per organization', async () => {
  const org = await testPrisma.organization.create({ data: { name: 'Acme', slug: 'acme' } })
  const base = { organizationId: org.id, to: ['a@example.com'], from: 'x@acme.test', subject: 's', html: 'h', text: 't', idempotencyKey: 'k1' }
  await testPrisma.message.create({ data: base })
  await expect(testPrisma.message.create({ data: base })).rejects.toThrow()
})
