import type { Asset } from '@prisma/client'
import { getBrandKit, listLogoAssets } from '@/lib/brand/brand-kit'
import { listAssets } from '@/lib/content/assets'
import { listSurveys } from '@/lib/surveys/surveys'

/**
 * Everything the design editor needs that lives in the database, loaded once on the server and
 * handed to the client as plain data. Every query is org-scoped by its own helper.
 */

export type EditorAsset = { id: string; name: string; width: number | null; height: number | null }
export type EditorSurvey = { id: string; name: string; slug: string; published: boolean }

export type EditorResources = {
  images: EditorAsset[]
  logos: EditorAsset[]
  surveys: EditorSurvey[]
  brandColors: string[]
  brandFonts: string[]
  /** Absolute origin, so an email carries a full URL for an asset rather than a dashboard-only path. */
  baseUrl: string
}

function toEditorAsset(asset: Asset): EditorAsset {
  return { id: asset.id, name: asset.name, width: asset.width, height: asset.height }
}

export async function editorResources(organizationId: string): Promise<EditorResources> {
  const kit = await getBrandKit(organizationId)
  const [images, logos, surveys] = await Promise.all([
    listAssets(organizationId, { kind: 'image', sort: 'newest', perPage: 100 }),
    listLogoAssets(organizationId, kit.logoAssetIds),
    listSurveys(organizationId, { limit: 100 }),
  ])
  return {
    images: images.items.map(toEditorAsset),
    logos: logos.map(toEditorAsset),
    surveys: surveys.items.map((s) => ({ id: s.id, name: s.name, slug: s.slug, published: s.status === 'published' })),
    brandColors: kit.colors,
    brandFonts: [...new Set(kit.fonts.map((f) => f.name))].slice(0, 12),
    baseUrl: (process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/+$/, ''),
  }
}
