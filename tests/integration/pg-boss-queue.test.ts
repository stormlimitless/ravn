import { afterAll, expect, test } from 'vitest'
import { createPgBoss, PgBossQueue } from '@/lib/queue/pg-boss'

const boss = await createPgBoss(process.env.TEST_DATABASE_URL!)
afterAll(() => boss.stop({ graceful: false }))

test('enqueued job is delivered to a worker', async () => {
  const queue = new PgBossQueue(boss)
  const received: string[] = []
  await boss.work<{ messageId: string }>('email.send', async (jobs) => {
    for (const job of jobs) received.push(job.data.messageId)
  })
  await queue.enqueue('email.send', { messageId: 'abc' })
  await new Promise((r) => setTimeout(r, 3000))
  expect(received).toContain('abc')
})

test('a job expiry is accepted by pg-boss', async () => {
  await expect(new PgBossQueue(boss).enqueue('campaign.send', { campaignId: 'c1' }, { expireInSeconds: 6 * 3600, singletonKey: 'c1:resume' })).resolves.toBeUndefined()
})
