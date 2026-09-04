import { prisma } from '@/lib/db/prisma'
import { getAwsClients } from './client'
import { createSesV2Sender, type SesSender } from './sender'

export async function getSenderForOrganization(organizationId: string): Promise<{ sender: SesSender; configurationSetName: string | null }> {
  const [{ ses }, config] = await Promise.all([
    getAwsClients(organizationId),
    prisma.sesConfiguration.findUnique({ where: { organizationId }, select: { configurationSetName: true } }),
  ])
  return { sender: createSesV2Sender(ses), configurationSetName: config?.configurationSetName ?? null }
}
