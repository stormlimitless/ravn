import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { getSenderForOrganization } from '@/lib/ses/sender-for-org'

beforeEach(resetDatabase)

test('returns configuration set name when configured and null otherwise', async () => {
  const { org } = await createTestOrg()
  await testPrisma.awsCredential.create({ data: { organizationId: org.id, accessKeyId: 'AKIA', secretEncrypted: (await import('@/lib/crypto/aes')).encrypt('x'), region: 'eu-west-1' } })
  expect((await getSenderForOrganization(org.id)).configurationSetName).toBeNull()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's' } })
  const result = await getSenderForOrganization(org.id)
  expect(result.configurationSetName).toBe('ravn-acme')
  expect(typeof result.sender.sendEmail).toBe('function')
})
