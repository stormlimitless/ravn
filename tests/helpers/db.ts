import { PrismaClient } from '@prisma/client'

const url = process.env.TEST_DATABASE_URL
if (!url) throw new Error('TEST_DATABASE_URL is not set')

process.env.DATABASE_URL = url

export const testPrisma = new PrismaClient({ datasources: { db: { url } } })

// Children first so plain DELETEs never hit a foreign key.
const TABLES = [
  'RateLimitBucket',
  'MessageEvent',
  'CampaignRecipient',
  'Message',
  'AutomationRun',
  'WebhookDelivery',
  'WebhookEndpoint',
  'Event',
  'Automation',
  'Campaign',
  'ContactImport',
  'ListMembership',
  'Contact',
  'List',
  'SesEventRaw',
  'Suppression',
  'ApiKey',
  'SesConfiguration',
  'SendingIdentity',
  'AwsCredential',
  'Invitation',
  'Session',
  'Membership',
  'User',
] as const

// Messages reference TemplateVersion and Template references its current
// version, so tenant tables go first, then the template pair, then organizations.
export async function resetDatabase() {
  await testPrisma.$transaction(TABLES.map((t) => testPrisma.$executeRawUnsafe(`DELETE FROM "${t}"`)))
  await testPrisma.$executeRawUnsafe('UPDATE "Template" SET "currentVersionId" = NULL')
  await testPrisma.$executeRawUnsafe('DELETE FROM "TemplateVersion"')
  await testPrisma.$executeRawUnsafe('DELETE FROM "Template"')
  await testPrisma.$executeRawUnsafe('DELETE FROM "Organization"')
}
