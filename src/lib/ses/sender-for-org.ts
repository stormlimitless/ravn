import { prisma } from '@/lib/db/prisma'
import { getAwsClients } from './client'
import { createSesV2Sender, type SesSender } from './sender'

async function buildSender(organizationId: string): Promise<SesSender> {
  const { ses } = await getAwsClients(organizationId)
  return createSesV2Sender(ses)
}

type CacheEntry = { updatedAt: number; value: Awaited<ReturnType<typeof buildSender>> }
const cache = new Map<string, CacheEntry>()

export function clearSenderCache(): void {
  cache.clear()
}

async function getCachedSender(organizationId: string): Promise<SesSender> {
  const cred = await prisma.awsCredential.findUnique({ where: { organizationId }, select: { updatedAt: true } })
  const updatedAt = cred?.updatedAt.getTime() ?? 0
  const cached = cache.get(organizationId)
  if (cached && cached.updatedAt === updatedAt) return cached.value
  const value = await buildSender(organizationId)
  cache.set(organizationId, { updatedAt, value })
  return value
}

export async function getSenderForOrganization(organizationId: string): Promise<{ sender: SesSender; configurationSetName: string | null }> {
  const [sender, config] = await Promise.all([
    getCachedSender(organizationId),
    prisma.sesConfiguration.findUnique({ where: { organizationId }, select: { configurationSetName: true } }),
  ])
  return { sender, configurationSetName: config?.configurationSetName ?? null }
}
