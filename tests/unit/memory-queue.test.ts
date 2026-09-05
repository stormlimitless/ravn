import { expect, test } from 'vitest'
import { MemoryQueue } from '@/lib/queue/memory'

test('records enqueued jobs and takes them by name', async () => {
  const q = new MemoryQueue()
  await q.enqueue('email.send', { messageId: 'm1' })
  await q.enqueue('ses.event', { rawId: 'r1' })
  expect(q.jobs).toHaveLength(2)
  expect(q.take('email.send')).toEqual([{ messageId: 'm1' }])
  expect(q.take('email.send')).toEqual([])
  expect(q.jobs).toHaveLength(1)
})

test('keeps enqueue options so tests can assert on startAfter', async () => {
  const q = new MemoryQueue()
  const at = new Date('2026-09-05T10:00:00Z')
  await q.enqueue('campaign.send', { campaignId: 'c1' }, { startAfter: at, singletonKey: 'c1' })
  expect(q.jobs[0]).toEqual({ name: 'campaign.send', data: { campaignId: 'c1' }, options: { startAfter: at, singletonKey: 'c1' } })
})
