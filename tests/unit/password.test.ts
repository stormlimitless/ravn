import { expect, test } from 'vitest'
import { hashPassword, verifyPassword } from '@/lib/auth/password'

test('verifies correct password and rejects wrong one', async () => {
  const stored = await hashPassword('hunter22')
  expect(stored.startsWith('scrypt$')).toBe(true)
  expect(await verifyPassword('hunter22', stored)).toBe(true)
  expect(await verifyPassword('hunter23', stored)).toBe(false)
  expect(await verifyPassword('hunter22', 'garbage')).toBe(false)
})
