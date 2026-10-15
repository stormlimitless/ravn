import type { Asset, BrandKit as BrandKitRow, Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/db/prisma'
import { getAsset } from '@/lib/content/assets'
import { expandHex, HEX_COLOR } from './contrast'

export class BrandKitError extends Error {
  constructor(readonly code: 'invalid_color' | 'invalid_font' | 'invalid_button_style' | 'invalid_logo', message: string) {
    super(message)
    this.name = 'BrandKitError'
  }
}

// Canonicalised to lowercase six digits, so '#FFF' and '#ffffff' cannot both occupy a palette and
// either notation removes the same swatch. The regex has already vetted the shape by this point.
export const HexColorSchema = z.string().trim().regex(HEX_COLOR, 'Enter a hex color like #181548.').transform((hex) => expandHex(hex) ?? hex.toLowerCase())

export const BrandFontSchema = z.object({
  name: z.string().trim().min(1, 'Enter a font name.').max(100, 'Use at most 100 characters.'),
  category: z.enum(['heading', 'body']),
})
export type BrandFont = z.infer<typeof BrandFontSchema>
export type BrandFontCategory = BrandFont['category']

export const ButtonStyleSchema = z.object({
  name: z.string().trim().min(1, 'Enter a style name.').max(100, 'Use at most 100 characters.'),
  backgroundColor: HexColorSchema,
  textColor: HexColorSchema,
  borderRadius: z.number().int().min(0, 'Corner radius cannot be negative.').max(64, 'Corner radius must be 64px or less.'),
  borderWidth: z.number().int().min(0, 'Border width cannot be negative.').max(16, 'Border width must be 16px or less.'),
  borderColor: HexColorSchema,
})
export type ButtonStyle = z.infer<typeof ButtonStyleSchema>

export const BrandColorsSchema = z.array(HexColorSchema).max(60, 'A brand kit holds at most 60 colors.')
export const BrandFontsSchema = z.array(BrandFontSchema).max(12, 'A brand kit holds at most 12 fonts.')
export const ButtonStylesSchema = z.array(ButtonStyleSchema).max(24, 'A brand kit holds at most 24 button styles.')
export const LogoAssetIdsSchema = z.array(z.string().min(1)).max(20, 'A brand kit holds at most 20 logos.')

export type BrandKit = {
  id: string
  organizationId: string
  /** Ordered — the first id is the primary logo. */
  logoAssetIds: string[]
  fonts: BrandFont[]
  colors: string[]
  buttonStyles: ButtonStyle[]
  createdAt: Date
  updatedAt: Date
}

// The Json columns carry no DB-level shape, so a row left behind by hand-written SQL or an
// older payload shape falls back to an empty list rather than throwing and blanking the page.
function parseFonts(value: unknown): BrandFont[] {
  const parsed = BrandFontsSchema.safeParse(value)
  return parsed.success ? parsed.data : []
}

function parseButtonStyles(value: unknown): ButtonStyle[] {
  const parsed = ButtonStylesSchema.safeParse(value)
  return parsed.success ? parsed.data : []
}

function toBrandKit(row: BrandKitRow): BrandKit {
  return {
    id: row.id,
    organizationId: row.organizationId,
    logoAssetIds: row.logoAssetIds,
    fonts: parseFonts(row.fonts),
    // colors is a plain String[], so each entry stands alone: drop the non-hex ones instead of
    // discarding a whole palette over a single bad value.
    colors: row.colors.flatMap((color) => {
      const parsed = HexColorSchema.safeParse(color)
      return parsed.success ? [parsed.data] : []
    }),
    buttonStyles: parseButtonStyles(row.buttonStyles),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

type KitWrite = {
  logoAssetIds?: string[]
  fonts?: Prisma.InputJsonValue
  colors?: string[]
  buttonStyles?: Prisma.InputJsonValue
}

async function write(organizationId: string, data: KitWrite): Promise<BrandKit> {
  // Upsert rather than update: a mutator can be this organization's first ever touch of its kit.
  const row = await prisma.brandKit.upsert({ where: { organizationId }, update: data, create: { organizationId, ...data } })
  return toBrandKit(row)
}

function dedupe(values: string[]): string[] {
  return [...new Set(values)]
}

export async function getBrandKit(organizationId: string): Promise<BrandKit> {
  const existing = await prisma.brandKit.findUnique({ where: { organizationId } })
  if (existing) return toBrandKit(existing)
  // Materialise an empty kit on first access so callers never deal with null. Upsert rather
  // than create absorbs a second concurrent first access.
  return toBrandKit(await prisma.brandKit.upsert({ where: { organizationId }, update: {}, create: { organizationId } }))
}

/** Resolves logo ids to assets in kit order. An id whose asset is gone is skipped, never rendered. */
export async function listLogoAssets(organizationId: string, logoAssetIds: string[]): Promise<Asset[]> {
  const found = await Promise.all(logoAssetIds.map((id) => getAsset(organizationId, id)))
  return found.filter((asset): asset is Asset => asset !== null)
}

export async function setColors(organizationId: string, colors: string[]): Promise<BrandKit> {
  const parsed = BrandColorsSchema.safeParse(colors)
  if (!parsed.success) throw new BrandKitError('invalid_color', parsed.error.issues[0].message)
  return write(organizationId, { colors: dedupe(parsed.data) })
}

export async function addColor(organizationId: string, color: string): Promise<BrandKit> {
  const parsed = HexColorSchema.safeParse(color)
  if (!parsed.success) throw new BrandKitError('invalid_color', parsed.error.issues[0].message)
  const kit = await getBrandKit(organizationId)
  if (kit.colors.includes(parsed.data)) return kit
  return setColors(organizationId, [...kit.colors, parsed.data])
}

export async function removeColor(organizationId: string, color: string): Promise<BrandKit> {
  const parsed = HexColorSchema.safeParse(color)
  if (!parsed.success) throw new BrandKitError('invalid_color', parsed.error.issues[0].message)
  const kit = await getBrandKit(organizationId)
  return write(organizationId, { colors: kit.colors.filter((c) => c !== parsed.data) })
}

export async function setFonts(organizationId: string, fonts: unknown): Promise<BrandKit> {
  const parsed = BrandFontsSchema.safeParse(fonts)
  if (!parsed.success) throw new BrandKitError('invalid_font', parsed.error.issues[0].message)
  return write(organizationId, { fonts: parsed.data as Prisma.InputJsonValue })
}

export async function setButtonStyles(organizationId: string, buttonStyles: unknown): Promise<BrandKit> {
  const parsed = ButtonStylesSchema.safeParse(buttonStyles)
  if (!parsed.success) throw new BrandKitError('invalid_button_style', parsed.error.issues[0].message)
  return write(organizationId, { buttonStyles: parsed.data as Prisma.InputJsonValue })
}

export async function setLogoAssetIds(organizationId: string, ids: string[]): Promise<BrandKit> {
  const parsed = LogoAssetIdsSchema.safeParse(ids)
  if (!parsed.success) throw new BrandKitError('invalid_logo', parsed.error.issues[0].message)
  // Ids arrive from the browser, so keep the caller's order but store only assets this
  // organization still owns. That also prunes logos deleted from the content studio.
  const owned = await listLogoAssets(organizationId, dedupe(parsed.data))
  return write(organizationId, { logoAssetIds: owned.map((asset) => asset.id) })
}
