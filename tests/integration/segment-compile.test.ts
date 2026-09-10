import { Prisma } from '@prisma/client'
import { beforeEach, expect, test } from 'vitest'
import { testPrisma, resetDatabase } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { compileFilter } from '@/lib/segments/compile'
import type { Filter } from '@/lib/segments/schemas'

let orgId = ''
let listId = ''

async function matching(filter: Filter): Promise<string[]> {
  const rows = await testPrisma.$queryRaw<Array<{ email: string }>>(
    Prisma.sql`SELECT c.email FROM "Contact" c WHERE c."organizationId" = ${orgId} AND ${compileFilter(filter)} ORDER BY c.email`,
  )
  return rows.map((r) => r.email)
}

beforeEach(async () => {
  await resetDatabase()
  const { org } = await createTestOrg({ slug: 'seg', email: 'seg@example.com' })
  orgId = org.id
  const list = await testPrisma.list.create({ data: { organizationId: orgId, name: 'News', slug: 'news' } })
  listId = list.id

  const day = 86_400_000
  const mk = (email: string, data: Record<string, unknown>) => testPrisma.contact.create({ data: { organizationId: orgId, email, ...data } })

  await mk('pro@x.io', { attributes: { plan: 'pro', seats: 12, active: true, org: { tier: 'gold' } }, tags: ['vip', 'beta'] })
  await mk('free@x.io', { attributes: { plan: 'free', seats: 2, active: false }, tags: ['beta'] })
  await mk('bare@x.io', { attributes: {}, tags: [] })
  await mk('bounced@x.io', { attributes: { seats: 'many' }, status: 'bounced' })
  await mk('old@x.io', { attributes: {}, createdAt: new Date(Date.now() - 400 * day) })
})

test('an empty all matches everyone and an empty any matches nobody', async () => {
  expect(await matching({ all: [] })).toHaveLength(5)
  expect(await matching({ any: [] })).toEqual([])
})

test('attribute equality and inequality compare as text', async () => {
  expect(await matching({ all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] })).toEqual(['pro@x.io'])
  expect(await matching({ all: [{ kind: 'attribute', path: 'active', op: 'eq', value: 'true' }] })).toEqual(['pro@x.io'])
  // ne is IS DISTINCT FROM, so a contact with no such attribute is not pro either.
  expect(await matching({ all: [{ kind: 'attribute', path: 'plan', op: 'ne', value: 'pro' }] })).toEqual(['bare@x.io', 'bounced@x.io', 'free@x.io', 'old@x.io'])
})

test('a dotted attribute path reads a nested value', async () => {
  expect(await matching({ all: [{ kind: 'attribute', path: 'org.tier', op: 'eq', value: 'gold' }] })).toEqual(['pro@x.io'])
})

test('contains is a case-insensitive substring match', async () => {
  expect(await matching({ all: [{ kind: 'attribute', path: 'plan', op: 'contains', value: 'RE' }] })).toEqual(['free@x.io'])
})

// The guard matters: "many" is a stored string under a numeric operator, and an unguarded cast would raise
// for every row rather than simply not matching this one.
test('a numeric comparison skips a non-numeric stored value instead of raising', async () => {
  expect(await matching({ all: [{ kind: 'attribute', path: 'seats', op: 'gt', value: '5' }] })).toEqual(['pro@x.io'])
  expect(await matching({ all: [{ kind: 'attribute', path: 'seats', op: 'lte', value: '2' }] })).toEqual(['free@x.io'])
})

// "many" fails the guard on its first character. A digits-junk-digits value is the case that gets
// through a guard whose dot is unescaped, and it takes the whole query down with it.
test('a numeric comparison skips a value that merely starts and ends with digits', async () => {
  await testPrisma.contact.create({ data: { organizationId: orgId, email: 'messy@x.io', attributes: { seats: '3 4' } } })
  expect(await matching({ all: [{ kind: 'attribute', path: 'seats', op: 'gt', value: '5' }] })).toEqual(['pro@x.io'])
  expect(await matching({ all: [{ kind: 'attribute', path: 'seats', op: 'lt', value: '100' }] })).toEqual(['free@x.io', 'pro@x.io'])
})

// One stored value that reaches the cast takes down the whole query for every contact, so the
// guard is asserted over the shapes a JSON attribute can actually hold rather than one example.
test('no stored value can make a numeric comparison raise', async () => {
  const hostile = ['many', '3 4', '12x3', '5-7', '1.2.3', '', '   ', '-', '.', '-.', '1e5', 'NaN', 'Infinity', '0x10', ' 7 ', '+5', '1,5', 'null', '9'.repeat(400), '007', '-0']
  await testPrisma.contact.createMany({
    data: hostile.map((seats, i) => ({ organizationId: orgId, email: `h${String(i).padStart(3, '0')}@x.io`, attributes: { seats } })),
  })
  for (const op of ['gt', 'gte', 'lt', 'lte'] as const) {
    await expect(matching({ all: [{ kind: 'attribute', path: 'seats', op, value: '5' }] }), op).resolves.toBeInstanceOf(Array)
  }
})

test('a numeric comparison matches only values that are entirely a number', async () => {
  await testPrisma.contact.createMany({
    data: [
      { organizationId: orgId, email: 'plain@x.io', attributes: { seats: '7' } },
      { organizationId: orgId, email: 'decimal@x.io', attributes: { seats: '7.5' } },
      { organizationId: orgId, email: 'negative@x.io', attributes: { seats: '-7' } },
      { organizationId: orgId, email: 'trailing@x.io', attributes: { seats: '7 seats' } },
    ],
  })
  // pro@x.io stores the number 12, which jsonb renders as "12".
  expect(await matching({ all: [{ kind: 'attribute', path: 'seats', op: 'gt', value: '5' }] })).toEqual(['decimal@x.io', 'plain@x.io', 'pro@x.io'])
  expect(await matching({ all: [{ kind: 'attribute', path: 'seats', op: 'lt', value: '0' }] })).toEqual(['negative@x.io'])
})

test('exists and not_exists distinguish a missing key from an empty object', async () => {
  expect(await matching({ all: [{ kind: 'attribute', path: 'plan', op: 'exists' }] })).toEqual(['free@x.io', 'pro@x.io'])
  expect(await matching({ all: [{ kind: 'attribute', path: 'plan', op: 'not_exists' }] })).toEqual(['bare@x.io', 'bounced@x.io', 'old@x.io'])
})

test('tag membership and its negation', async () => {
  expect(await matching({ all: [{ kind: 'tag', op: 'has', value: 'vip' }] })).toEqual(['pro@x.io'])
  expect(await matching({ all: [{ kind: 'tag', op: 'not_has', value: 'beta' }] })).toEqual(['bare@x.io', 'bounced@x.io', 'old@x.io'])
})

test('list subscription and its negation', async () => {
  const contact = await testPrisma.contact.findFirstOrThrow({ where: { organizationId: orgId, email: 'pro@x.io' } })
  await testPrisma.listMembership.create({ data: { organizationId: orgId, contactId: contact.id, listId } })
  expect(await matching({ all: [{ kind: 'list', op: 'subscribed', listId }] })).toEqual(['pro@x.io'])
  expect(await matching({ all: [{ kind: 'list', op: 'not_subscribed', listId }] })).toEqual(['bare@x.io', 'bounced@x.io', 'free@x.io', 'old@x.io'])
})

test('status matches any of the listed values', async () => {
  expect(await matching({ all: [{ kind: 'status', value: ['bounced'] }] })).toEqual(['bounced@x.io'])
  expect(await matching({ all: [{ kind: 'status', value: ['bounced', 'complained'] }] })).toEqual(['bounced@x.io'])
})

test('creation date before, after and within a window', async () => {
  const cutoff = new Date(Date.now() - 100 * 86_400_000).toISOString()
  expect(await matching({ all: [{ kind: 'created', op: 'before', at: cutoff }] })).toEqual(['old@x.io'])
  expect(await matching({ all: [{ kind: 'created', op: 'after', at: cutoff }] })).toHaveLength(4)
  expect(await matching({ all: [{ kind: 'created', op: 'within_days', days: 30 }] })).toHaveLength(4)
})

test('an event condition counts occurrences inside its window', async () => {
  const contact = await testPrisma.contact.findFirstOrThrow({ where: { organizationId: orgId, email: 'pro@x.io' } })
  const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000)
  for (const daysAgo of [1, 2, 400]) {
    await testPrisma.event.create({ data: { organizationId: orgId, contactId: contact.id, name: 'order.placed', occurredAt: at(daysAgo) } })
  }
  expect(await matching({ all: [{ kind: 'event', op: 'did', name: 'order.placed', withinDays: null, atLeast: 3 }] })).toEqual(['pro@x.io'])
  expect(await matching({ all: [{ kind: 'event', op: 'did', name: 'order.placed', withinDays: 30, atLeast: 3 }] })).toEqual([])
  expect(await matching({ all: [{ kind: 'event', op: 'did', name: 'order.placed', withinDays: 30, atLeast: 2 }] })).toEqual(['pro@x.io'])
  expect(await matching({ all: [{ kind: 'event', op: 'not_did', name: 'order.placed', withinDays: null, atLeast: 1 }] })).toHaveLength(4)
})

test('an engagement condition walks message to message event', async () => {
  const contact = await testPrisma.contact.findFirstOrThrow({ where: { organizationId: orgId, email: 'pro@x.io' } })
  const message = await testPrisma.message.create({
    data: { organizationId: orgId, contactId: contact.id, to: [contact.email], from: 'a@b.io', subject: 'x', html: '<p>x</p>', text: 'x', state: 'sent' },
  })
  await testPrisma.messageEvent.create({ data: { messageId: message.id, type: 'open', payload: {}, occurredAt: new Date() } })
  expect(await matching({ all: [{ kind: 'engagement', op: 'opened', negate: false, withinDays: 30 }] })).toEqual(['pro@x.io'])
  expect(await matching({ all: [{ kind: 'engagement', op: 'clicked', negate: false, withinDays: 30 }] })).toEqual([])
  expect(await matching({ all: [{ kind: 'engagement', op: 'opened', negate: true, withinDays: 30 }] })).toHaveLength(4)
})

test('all and any combine, and nest', async () => {
  const both: Filter = { all: [{ kind: 'tag', op: 'has', value: 'beta' }, { kind: 'attribute', path: 'plan', op: 'eq', value: 'pro' }] }
  expect(await matching(both)).toEqual(['pro@x.io'])
  const either: Filter = { any: [{ kind: 'tag', op: 'has', value: 'vip' }, { kind: 'status', value: ['bounced'] }] }
  expect(await matching(either)).toEqual(['bounced@x.io', 'pro@x.io'])
  const nested: Filter = { all: [{ any: [{ kind: 'tag', op: 'has', value: 'vip' }, { kind: 'tag', op: 'has', value: 'beta' }] }, { kind: 'attribute', path: 'plan', op: 'eq', value: 'free' }] }
  expect(await matching(nested)).toEqual(['free@x.io'])
})

// The path and the value are the two strings closest to SQL. Neither may be treated as anything but data.
test('a hostile attribute path and tag value are bound, not interpolated', async () => {
  expect(await matching({ all: [{ kind: 'tag', op: 'has', value: "x'; DROP TABLE \"Contact\"; --" }] })).toEqual([])
  expect(await matching({ all: [{ kind: 'attribute', path: 'plan', op: 'eq', value: "' OR 1=1 --" }] })).toEqual([])
  expect(await testPrisma.contact.count({ where: { organizationId: orgId } })).toBe(5)
})
