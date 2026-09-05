import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { reserveSendSlots } from '@/lib/campaigns/pacing'

let orgId: string
beforeEach(async () => {
  await resetDatabase()
  orgId = (await createTestOrg()).org.id
})

test('a null or past cursor starts now and advances by count / rate', async () => {
  const before = Date.now()
  const start = await reserveSendSlots(orgId, 10, 2)
  expect(Math.abs(start.getTime() - before)).toBeLessThan(5_000)
  const cursor = (await testPrisma.organization.findUniqueOrThrow({ where: { id: orgId } })).sendSlotCursor!
  expect(cursor.getTime() - start.getTime()).toBe(5_000)
  await testPrisma.organization.update({ where: { id: orgId }, data: { sendSlotCursor: new Date(Date.now() - 60_000) } })
  const again = await reserveSendSlots(orgId, 1, 1)
  expect(Math.abs(again.getTime() - Date.now())).toBeLessThan(5_000)
})

test('a future cursor is honoured so concurrent campaigns share the budget', async () => {
  const future = new Date(Date.now() + 120_000)
  await testPrisma.organization.update({ where: { id: orgId }, data: { sendSlotCursor: future } })
  const first = await reserveSendSlots(orgId, 4, 1)
  expect(first.getTime()).toBe(future.getTime())
  const second = await reserveSendSlots(orgId, 4, 1)
  expect(second.getTime()).toBe(future.getTime() + 4_000)
  await expect(reserveSendSlots('missing', 1, 1)).rejects.toThrow('not found')
})
