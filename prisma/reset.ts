import type { PrismaClient } from '@prisma/client'

// Children first so plain DELETEs never hit a foreign key.
export const TABLES = [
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
  'SegmentSnapshot',
  'SegmentMembership',
  'Segment',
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
export async function resetTables(prisma: PrismaClient) {
  await prisma.$transaction(TABLES.map((t) => prisma.$executeRawUnsafe(`DELETE FROM "${t}"`)))
  await prisma.$executeRawUnsafe('UPDATE "Template" SET "currentVersionId" = NULL')
  await prisma.$executeRawUnsafe('DELETE FROM "TemplateVersion"')
  await prisma.$executeRawUnsafe('DELETE FROM "Template"')
  await prisma.$executeRawUnsafe('DELETE FROM "Organization"')
}
