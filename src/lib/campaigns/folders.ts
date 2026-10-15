import type { CampaignFolder } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'

export class FolderError extends Error {
  constructor(readonly code: 'not_found' | 'name_taken', message: string) {
    super(message)
    this.name = 'FolderError'
  }
}

export async function listFolders(organizationId: string): Promise<CampaignFolder[]> {
  return prisma.campaignFolder.findMany({ where: { organizationId }, orderBy: { name: 'asc' } })
}

export async function createFolder(organizationId: string, name: string): Promise<CampaignFolder> {
  const taken = await prisma.campaignFolder.findUnique({ where: { organizationId_name: { organizationId, name } } })
  if (taken) throw new FolderError('name_taken', 'A folder with that name already exists.')
  return prisma.campaignFolder.create({ data: { organizationId, name } })
}

export async function renameFolder(organizationId: string, id: string, name: string): Promise<CampaignFolder> {
  const taken = await prisma.campaignFolder.findUnique({ where: { organizationId_name: { organizationId, name } } })
  if (taken && taken.id !== id) throw new FolderError('name_taken', 'A folder with that name already exists.')
  const result = await prisma.campaignFolder.updateMany({ where: { id, organizationId }, data: { name } })
  if (result.count === 0) throw new FolderError('not_found', 'Folder not found.')
  return prisma.campaignFolder.findFirstOrThrow({ where: { id, organizationId } })
}

export async function deleteFolder(organizationId: string, id: string): Promise<void> {
  // Campaign.folderId is onDelete: SetNull — campaigns in this folder are simply unfiled, not deleted.
  const result = await prisma.campaignFolder.deleteMany({ where: { id, organizationId } })
  if (result.count === 0) throw new FolderError('not_found', 'Folder not found.')
}

export async function moveCampaignsToFolder(organizationId: string, campaignIds: string[], folderId: string | null): Promise<number> {
  if (folderId) {
    const folder = await prisma.campaignFolder.findFirst({ where: { id: folderId, organizationId }, select: { id: true } })
    if (!folder) throw new FolderError('not_found', 'Folder not found.')
  }
  const result = await prisma.campaign.updateMany({ where: { id: { in: campaignIds }, organizationId }, data: { folderId } })
  return result.count
}
