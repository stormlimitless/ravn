import { beforeEach, expect, test } from 'vitest'
import { resetDatabase, testPrisma } from '../helpers/db'
import { createTestOrg } from '../helpers/org'
import { clearSenderCache, getSenderForOrganization } from '@/lib/ses/sender-for-org'

beforeEach(async () => {
  await resetDatabase()
  clearSenderCache()
})

test('returns configuration set name when configured and null otherwise', async () => {
  const { org } = await createTestOrg()
  await testPrisma.awsCredential.create({ data: { organizationId: org.id, accessKeyId: 'AKIA', secretEncrypted: (await import('@/lib/crypto/aes')).encrypt('x'), region: 'eu-west-1' } })
  expect((await getSenderForOrganization(org.id)).configurationSetName).toBeNull()
  await testPrisma.sesConfiguration.create({ data: { organizationId: org.id, configurationSetName: 'ravn-acme', webhookSecret: 's' } })
  const result = await getSenderForOrganization(org.id)
  expect(result.configurationSetName).toBe('ravn-acme')
  expect(typeof result.sender.sendEmail).toBe('function')
})

test('caches the sender per organization and rebuilds it when the credential changes', async () => {
  const { org } = await createTestOrg()
  const { encrypt } = await import('@/lib/crypto/aes')
  await testPrisma.awsCredential.create({ data: { organizationId: org.id, accessKeyId: 'AKIA', secretEncrypted: encrypt('x'), region: 'eu-west-1' } })

  const first = await getSenderForOrganization(org.id)
  const second = await getSenderForOrganization(org.id)
  expect(second.sender).toBe(first.sender)

  await testPrisma.awsCredential.update({ where: { organizationId: org.id }, data: { accessKeyId: 'AKIA2' } })
  const third = await getSenderForOrganization(org.id)
  expect(third.sender).not.toBe(first.sender)
})
