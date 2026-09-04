import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { MemoryQueue } from '@/lib/queue/memory'
import { handleSnsMessage } from '@/lib/ses/sns'
import { signed } from '../helpers/sns-sign'

beforeEach(resetDatabase)

test('stores notification raw and enqueues job', async () => {
  const { org } = await createTestOrg()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's3cret' } })
  const queue = new MemoryQueue()
  const result = await handleSnsMessage(org.id, signed({}), { queue, fetchText: async () => '' })
  expect(result.status).toBe(200)
  const raw = await testPrisma.sesEventRaw.findMany()
  expect(raw).toHaveLength(1)
  expect(queue.take('ses.event')).toEqual([{ rawId: raw[0].id }])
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
