import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { MemoryQueue } from '@/lib/queue/memory'
import { handleSnsMessage } from '@/lib/ses/sns'
import { signed } from '../helpers/sns-sign'

const TOPIC_ARN = 'arn:aws:sns:eu-west-1:123:ravn'

beforeEach(resetDatabase)

test('stores notification raw and enqueues job', async () => {
  const { org } = await createTestOrg()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's3cret', snsTopicArn: TOPIC_ARN } })
  const queue = new MemoryQueue()
  const result = await handleSnsMessage(org.id, signed({}), { queue, fetchText: async () => '' })
  expect(result.status).toBe(200)
  const raw = await testPrisma.sesEventRaw.findMany()
  expect(raw).toHaveLength(1)
  expect(queue.take('ses.event')).toEqual([{ rawId: raw[0].id }])
})

test('rejects a notification from a different topic and stores nothing', async () => {
  const { org } = await createTestOrg()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's3cret', snsTopicArn: TOPIC_ARN } })
  const queue = new MemoryQueue()
  const msg = signed({ TopicArn: 'arn:aws:sns:eu-west-1:123:other' })
  const result = await handleSnsMessage(org.id, msg, { queue, fetchText: async () => '' })
  expect(result.status).toBe(403)
  const raw = await testPrisma.sesEventRaw.findMany()
  expect(raw).toHaveLength(0)
  expect(queue.take('ses.event')).toEqual([])
})

test('posting the same notification twice stores one row and enqueues one job', async () => {
  const { org } = await createTestOrg()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's3cret', snsTopicArn: TOPIC_ARN } })
  const queue = new MemoryQueue()
  const msg = signed({})
  await handleSnsMessage(org.id, msg, { queue, fetchText: async () => '' })
  const second = await handleSnsMessage(org.id, msg, { queue, fetchText: async () => '' })
  expect(second.status).toBe(200)
  const raw = await testPrisma.sesEventRaw.findMany()
  expect(raw).toHaveLength(1)
  expect(queue.take('ses.event')).toHaveLength(1)
})

test('confirms subscription and marks configuration confirmed', async () => {
  const { org } = await createTestOrg()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's3cret' } })
  const fetched: string[] = []
  const msg = signed({ Type: 'SubscriptionConfirmation', Token: 'tok', SubscribeURL: 'https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription' })
  const result = await handleSnsMessage(org.id, msg, { queue: new MemoryQueue(), fetchText: async (u) => { fetched.push(u); return '<ConfirmSubscriptionResponse><SubscriptionArn>arn:sub</SubscriptionArn></ConfirmSubscriptionResponse>' } })
  expect(result.status).toBe(200)
  expect(fetched).toEqual([msg.SubscribeURL])
  const config = await testPrisma.sesConfiguration.findUniqueOrThrow({ where: { organizationId: org.id } })
  expect(config.status).toBe('confirmed')
  expect(config.subscriptionArn).toBe('arn:sub')
})

test('marks configuration error when confirmation response has no SubscriptionArn', async () => {
  const { org } = await createTestOrg()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's3cret' } })
  const msg = signed({ Type: 'SubscriptionConfirmation', Token: 'tok', SubscribeURL: 'https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription' })
  const result = await handleSnsMessage(org.id, msg, { queue: new MemoryQueue(), fetchText: async () => '<Error/>' })
  expect(result.status).toBe(200)
  const config = await testPrisma.sesConfiguration.findUniqueOrThrow({ where: { organizationId: org.id } })
  expect(config.status).toBe('error')
  expect(config.lastError).toBe('Subscription confirmation returned no SubscriptionArn')
})
