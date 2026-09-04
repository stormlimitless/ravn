import { afterEach, expect, test, vi } from 'vitest'
import { setQueue } from '@/lib/queue/queue'

afterEach(() => {
  setQueue(null)
  vi.resetModules()
  vi.doUnmock('@/lib/queue/pg-boss')
})

test('getQueue recovers after the first pg-boss start rejects', async () => {
  let attempt = 0
  vi.doMock('@/lib/queue/pg-boss', () => ({
    createPgBoss: vi.fn(async () => {
      attempt++
      if (attempt === 1) throw new Error('start failed')
      return { started: true }
    }),
    PgBossQueue: class {
      constructor(public boss: unknown) {}
    },
  }))

  const { getQueue } = await import('@/lib/queue/queue')
  await expect(getQueue()).rejects.toThrow('start failed')
  await expect(getQueue()).resolves.toBeInstanceOf(Object)
  expect(attempt).toBe(2)
})
