import type { Asset, AssetFolder, AssetKind, Prisma } from '@prisma/client'
import { prisma } from '@/lib/db/prisma'
import { imageDimensions } from './dimensions'
import { deleteAssetFile, writeAssetFile } from './storage'

export const MAX_ASSET_BYTES = 10 * 1024 * 1024

export const IMAGE_MIME = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'] as const
export const DOCUMENT_MIME = ['application/pdf'] as const
export const ALLOWED_MIME: string[] = [...IMAGE_MIME, ...DOCUMENT_MIME]

export const SORTS = ['newest', 'oldest', 'name_asc', 'name_desc', 'largest', 'smallest'] as const
export type Sort = (typeof SORTS)[number]

export const PER_PAGE = [25, 50, 100] as const

export type AssetFilter = {
  search?: string
  /** undefined = every folder, null = unfiled only, string = that folder. */
  folderId?: string | null
  kind?: AssetKind
  sort?: Sort
  page?: number
  perPage?: number
}

export type AssetPage = { items: Asset[]; total: number; page: number; perPage: number; pages: number }

export class AssetError extends Error {
  constructor(
    readonly code: 'not_found' | 'too_large' | 'unsupported_type' | 'empty' | 'name_taken',
    message: string
  ) {
    super(message)
    this.name = 'AssetError'
  }
}

const ORDER: Record<Sort, Prisma.AssetOrderByWithRelationInput[]> = {
  // id breaks ties so paging is stable when several rows share a timestamp or name.
  newest: [{ createdAt: 'desc' }, { id: 'desc' }],
  oldest: [{ createdAt: 'asc' }, { id: 'asc' }],
  name_asc: [{ name: 'asc' }, { id: 'asc' }],
  name_desc: [{ name: 'desc' }, { id: 'desc' }],
  largest: [{ bytes: 'desc' }, { id: 'desc' }],
  smallest: [{ bytes: 'asc' }, { id: 'asc' }],
}

function whereFor(organizationId: string, opts: AssetFilter): Prisma.AssetWhereInput {
  return {
    organizationId,
    ...(opts.folderId !== undefined ? { folderId: opts.folderId } : {}),
    ...(opts.kind ? { kind: opts.kind } : {}),
    ...(opts.search ? { name: { contains: opts.search, mode: 'insensitive' as const } } : {}),
  }
}

export async function listAssets(organizationId: string, opts: AssetFilter = {}): Promise<AssetPage> {
  const perPage = PER_PAGE.includes(opts.perPage as (typeof PER_PAGE)[number]) ? opts.perPage! : PER_PAGE[0]
  const where = whereFor(organizationId, opts)
  const total = await prisma.asset.count({ where })
  const pages = Math.max(1, Math.ceil(total / perPage))
  // Clamp rather than 404: deleting the last row of page 3 should land on a real page.
  const page = Math.min(Math.max(1, Math.trunc(opts.page ?? 1)), pages)
  const items = await prisma.asset.findMany({
    where,
    orderBy: ORDER[opts.sort ?? 'newest'],
    skip: (page - 1) * perPage,
    take: perPage,
  })
  return { items, total, page, perPage, pages }
}

export async function getAsset(organizationId: string, id: string): Promise<Asset | null> {
  return prisma.asset.findFirst({ where: { id, organizationId } })
}

export async function createAsset(
  organizationId: string,
  uploadedById: string | null,
  file: { name: string; mimeType: string; bytes: Buffer }
): Promise<Asset> {
  if (file.bytes.length === 0) throw new AssetError('empty', 'That file is empty.')
  if (file.bytes.length > MAX_ASSET_BYTES) throw new AssetError('too_large', 'Files must be 10 MB or smaller.')
  if (!ALLOWED_MIME.includes(file.mimeType)) throw new AssetError('unsupported_type', 'That file type is not supported.')
  const kind: AssetKind = file.mimeType.startsWith('image/') ? 'image' : 'document'
  // SVG has no raster header to read, so it stays unmeasured like documents do.
  const size = kind === 'image' ? imageDimensions(file.bytes) : null
  const asset = await prisma.asset.create({
    data: {
      organizationId,
      uploadedById,
      name: file.name.slice(0, 255),
      mimeType: file.mimeType,
      bytes: file.bytes.length,
      width: size?.width ?? null,
      height: size?.height ?? null,
      kind,
    },
  })
  // Row first, then bytes: an orphaned row renders as a broken thumbnail, whereas an
  // orphaned file would never be reachable or cleaned up.
  await writeAssetFile(asset.id, file.bytes)
  return asset
}

export async function renameAsset(organizationId: string, id: string, name: string): Promise<Asset> {
  const trimmed = name.trim().slice(0, 255)
  if (!trimmed) throw new AssetError('empty', 'Enter a file name.')
  const result = await prisma.asset.updateMany({ where: { id, organizationId }, data: { name: trimmed } })
  if (result.count === 0) throw new AssetError('not_found', 'File not found.')
  return prisma.asset.findFirstOrThrow({ where: { id, organizationId } })
}

export async function deleteAssets(organizationId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0
  const owned = await prisma.asset.findMany({ where: { id: { in: ids }, organizationId }, select: { id: true } })
  if (owned.length === 0) return 0
  await prisma.asset.deleteMany({ where: { id: { in: owned.map((a) => a.id) }, organizationId } })
  await Promise.all(owned.map((a) => deleteAssetFile(a.id)))
  return owned.length
}

export async function moveAssetsToFolder(organizationId: string, ids: string[], folderId: string | null): Promise<number> {
  if (ids.length === 0) return 0
  if (folderId) {
    const folder = await prisma.assetFolder.findFirst({ where: { id: folderId, organizationId }, select: { id: true } })
    if (!folder) throw new AssetError('not_found', 'Folder not found.')
  }
  const result = await prisma.asset.updateMany({ where: { id: { in: ids }, organizationId }, data: { folderId } })
  return result.count
}

export type FolderWithCount = AssetFolder & { assetCount: number }

export async function listAssetFolders(organizationId: string): Promise<FolderWithCount[]> {
  const [folders, counts] = await Promise.all([
    prisma.assetFolder.findMany({ where: { organizationId }, orderBy: { name: 'asc' } }),
    prisma.asset.groupBy({ by: ['folderId'], where: { organizationId, folderId: { not: null } }, _count: { _all: true } }),
  ])
  const byId = new Map(counts.map((c) => [c.folderId, c._count._all]))
  return folders.map((f) => ({ ...f, assetCount: byId.get(f.id) ?? 0 }))
}

export async function createAssetFolder(organizationId: string, name: string): Promise<AssetFolder> {
  const trimmed = name.trim()
  if (!trimmed) throw new AssetError('empty', 'Enter a folder name.')
  const taken = await prisma.assetFolder.findUnique({ where: { organizationId_name: { organizationId, name: trimmed } } })
  if (taken) throw new AssetError('name_taken', 'A folder with that name already exists.')
  return prisma.assetFolder.create({ data: { organizationId, name: trimmed } })
}

export async function deleteAssetFolder(organizationId: string, id: string): Promise<void> {
  // Asset.folderId is onDelete: SetNull — the files inside are unfiled, never deleted.
  const result = await prisma.assetFolder.deleteMany({ where: { id, organizationId } })
  if (result.count === 0) throw new AssetError('not_found', 'Folder not found.')
}
