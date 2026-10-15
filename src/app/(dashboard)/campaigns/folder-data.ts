import type { CampaignState } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { listFolders } from '@/lib/campaigns/folders'

export type FolderRailData = {
  folders: Array<{ id: string; name: string; count: number }>
  total: number
  unfiled: number
}

// The counts are faceted: they honour the state/archived filters already in effect, so the rail
// always adds up to the list sitting next to it rather than to some other, wider set of campaigns.
export async function folderRailData(organizationId: string, opts: { state?: CampaignState; archived: boolean }): Promise<FolderRailData> {
  const where = { organizationId, ...(opts.state ? { state: opts.state } : {}), archivedAt: opts.archived ? { not: null } : null }
  const [folders, rows] = await Promise.all([listFolders(organizationId), prisma.campaign.groupBy({ by: ['folderId'], where, _count: { _all: true } })])
  const counts = new Map(rows.map((r) => [r.folderId, r._count._all]))
  return {
    folders: folders.map((f) => ({ id: f.id, name: f.name, count: counts.get(f.id) ?? 0 })),
    total: rows.reduce((n, r) => n + r._count._all, 0),
    unfiled: counts.get(null) ?? 0,
  }
}
