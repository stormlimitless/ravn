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
