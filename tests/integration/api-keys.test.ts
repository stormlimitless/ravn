import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { authenticateApiKey, createApiKey, listApiKeys, revokeApiKey } from '@/lib/auth/api-keys'

beforeEach(resetDatabase)

test('created key authenticates and is stored hashed', async () => {
  const { org } = await createTestOrg()
  const { id, token, prefix } = await createApiKey(org.id, 'Backend', ['read', 'write'])
  expect(token).toMatch(/^ravn_live_[A-Za-z0-9_-]{40}$/)
  expect(prefix).toBe(token.slice(0, 18))
  const row = await testPrisma.apiKey.findUniqueOrThrow({ where: { id } })
  expect(row.keyHash).not.toContain(token)
  expect(row.scopes).toEqual(['read', 'write'])
  expect(await authenticateApiKey(`Bearer ${token}`)).toEqual({ apiKeyId: id, organizationId: org.id, scopes: ['read', 'write'] })
  expect(await authenticateApiKey('Bearer ravn_live_nope')).toBeNull()
  expect(await authenticateApiKey(null)).toBeNull()
})

test('revoked key no longer authenticates and list hides it', async () => {
  const { org } = await createTestOrg()
  const { id, token } = await createApiKey(org.id, 'Backend', ['read'])
  await revokeApiKey(org.id, id)
  expect(await authenticateApiKey(`Bearer ${token}`)).toBeNull()
  expect(await listApiKeys(org.id)).toHaveLength(0)
})
