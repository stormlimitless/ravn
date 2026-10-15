import { prisma } from '@/lib/db/prisma'
import { brandThemeOverrides, type CatalogTheme } from './theme'

/**
 * Read-only access to the org's brand kit. The kit itself is owned by lib/brand — this module
 * deliberately only reads the row, so the catalog never depends on that module's shape.
 *
 * `reason` tells the UI which honest state to show: there is no kit at all, or there is one but it
 * holds nothing we can apply. Either way the picker keeps working with the template's own colours.
 */
export type BrandTheme = { applied: true; overrides: Partial<CatalogTheme> } | { applied: false; reason: 'no_kit' | 'nothing_to_apply' }

export async function loadBrandTheme(organizationId: string): Promise<BrandTheme> {
  const kit = await prisma.brandKit.findUnique({
    where: { organizationId },
    select: { colors: true, fonts: true, buttonStyles: true },
  })
  if (!kit) return { applied: false, reason: 'no_kit' }
  const overrides = brandThemeOverrides(kit)
  return overrides ? { applied: true, overrides } : { applied: false, reason: 'nothing_to_apply' }
}

export const BRAND_HINTS: Record<'no_kit' | 'nothing_to_apply', string> = {
  no_kit: 'Set up a brand kit to apply your colours and fonts to a template.',
  nothing_to_apply: 'Your brand kit has no colours, fonts or button styles yet.',
}
