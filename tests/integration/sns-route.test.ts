import { afterAll, beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { setCertificateFetcher } from '@/lib/ses/sns'
import { POST } from '@/app/api/ses/events/[orgId]/[secret]/route'
import { publicPem, signed } from '../helpers/sns-sign'

const TOPIC_ARN = 'arn:aws:sns:eu-west-1:123:ravn'
const queue = new MemoryQueue()

setCertificateFetcher(async () => publicPem)
setQueue(queue)

afterAll(() => {
  setCertificateFetcher(null)
  setQueue(null)
})

beforeEach(resetDatabase)

function post(orgId: string, secret: string, body: string) {
  const req = new Request('https://ravn.test/api/ses/events', { method: 'POST', body })
  return POST(req, { params: Promise.resolve({ orgId, secret }) })
}

test('wrong secret returns 404', async () => {
  const { org } = await createTestOrg()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's3cret', snsTopicArn: TOPIC_ARN } })
  const res = await post(org.id, 'wrong-secret', JSON.stringify(signed({})))
  expect(res.status).toBe(404)
})

test('unparsable body returns 400', async () => {
  const { org } = await createTestOrg()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's3cret', snsTopicArn: TOPIC_ARN } })
  const res = await post(org.id, 's3cret', 'not json')
  expect(res.status).toBe(400)
})

test('valid body with wrong signature returns 403', async () => {
  const { org } = await createTestOrg()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's3cret', snsTopicArn: TOPIC_ARN } })
  const msg = { ...signed({}), Signature: 'dGFtcGVyZWQtc2lnbmF0dXJl' }
  const res = await post(org.id, 's3cret', JSON.stringify(msg))
  expect(res.status).toBe(403)
})

test('valid signed notification with matching topic returns 200 and enqueues one job', async () => {
  const { org } = await createTestOrg()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's3cret', snsTopicArn: TOPIC_ARN } })
  const res = await post(org.id, 's3cret', JSON.stringify(signed({})))
  expect(res.status).toBe(200)
  const raw = await testPrisma.sesEventRaw.findMany()
  expect(raw).toHaveLength(1)
  expect(queue.take('ses.event')).toEqual([{ rawId: raw[0].id }])
})
