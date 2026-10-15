/**
 * The handful of values every catalog template parameterises, so "Apply Brand Kit" is a re-render
 * with a different theme rather than a find-and-replace over finished HTML.
 *
 * Everything that reaches a `style` attribute is validated here: brand kit rows are user input and
 * the result is interpolated straight into email HTML.
 */
export type CatalogTheme = {
  /** Buttons, links and accent rules. */
  accent: string
  /** Text drawn on top of `accent`. */
  accentText: string
  heading: string
  text: string
  muted: string
  /** Outside the 600px card. */
  page: string
  /** The card itself. */
  surface: string
  /** Tinted panels and image placeholders. */
  panel: string
  border: string
  headingFont: string
  bodyFont: string
  /** Button corner radius in px, already clamped. */
  radius: number
}

const SANS = 'Helvetica, Arial, sans-serif'
const SERIF = "Georgia, 'Times New Roman', serif"

export const DEFAULT_THEME: CatalogTheme = {
  accent: '#007c89',
  accentText: '#ffffff',
  heading: '#1a1a1a',
  text: '#3a3a3a',
  muted: '#767676',
  page: '#f1efec',
  surface: '#ffffff',
  panel: '#f4f2ef',
  border: '#e2ded8',
  headingFont: SANS,
  bodyFont: SANS,
  radius: 4,
}

export const SERIF_THEME: Partial<CatalogTheme> = { headingFont: SERIF }

export function theme(overrides: Partial<CatalogTheme> | undefined): CatalogTheme {
  return overrides ? { ...DEFAULT_THEME, ...overrides } : DEFAULT_THEME
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

export function hexColor(value: unknown): string | null {
  return typeof value === 'string' && HEX.test(value.trim()) ? value.trim().toLowerCase() : null
}

function expand(hex: string): [number, number, number] {
  const h = hex.slice(1)
  const full = h.length === 3 ? h.replace(/./g, (c) => c + c) : h
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)]
}

/** Relative luminance, good enough to pick between white and near-black label text. */
export function readableOn(hex: string): string {
  const [r, g, b] = expand(hex).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? '#1a1a1a' : '#ffffff'
}

/** A font family is only ever a quoted name plus our own fallbacks — never raw CSS. */
export function fontStack(name: unknown): string | null {
  if (typeof name !== 'string') return null
  const clean = name.replace(/[^A-Za-z0-9 -]/g, '').replace(/\s+/g, ' ').trim().slice(0, 48)
  if (!clean) return null
  return `'${clean}', ${SANS}`
}

export type BrandKitRow = { colors: string[]; fonts: unknown; buttonStyles: unknown }

function firstRecord(value: unknown, pick: (row: Record<string, unknown>) => boolean): Record<string, unknown> | null {
  if (!Array.isArray(value)) return null
  for (const row of value) {
    if (row && typeof row === 'object' && !Array.isArray(row) && pick(row as Record<string, unknown>)) return row as Record<string, unknown>
  }
  return null
}

/**
 * Derives theme overrides from a brand kit row. Returns null when nothing usable is there — a kit
 * with no colours, no fonts and no button styles must not silently produce an unchanged template
 * that claims to be branded.
 */
export function brandThemeOverrides(kit: BrandKitRow | null | undefined): Partial<CatalogTheme> | null {
  if (!kit) return null
  const overrides: Partial<CatalogTheme> = {}

  const palette = (Array.isArray(kit.colors) ? kit.colors : []).map(hexColor).filter((c): c is string => c !== null)
  if (palette[0]) {
    overrides.accent = palette[0]
    overrides.accentText = readableOn(palette[0])
  }
  if (palette[1]) overrides.heading = palette[1]

  const button = firstRecord(kit.buttonStyles, (row) => hexColor(row.backgroundColor) !== null)
  if (button) {
    const bg = hexColor(button.backgroundColor)!
    overrides.accent = bg
    overrides.accentText = hexColor(button.textColor) ?? readableOn(bg)
    const radius = Number(button.borderRadius)
    if (Number.isFinite(radius)) overrides.radius = Math.min(32, Math.max(0, Math.trunc(radius)))
  }

  const heading = fontStack(firstRecord(kit.fonts, (row) => row.category === 'heading')?.name)
  const body = fontStack(firstRecord(kit.fonts, (row) => row.category === 'body')?.name)
  // A kit with a single unlabelled font still gets used, for both roles.
  const any = heading ?? body ?? fontStack(firstRecord(kit.fonts, () => true)?.name)
  if (heading ?? any) overrides.headingFont = heading ?? any!
  if (body ?? any) overrides.bodyFont = body ?? any!

  return Object.keys(overrides).length > 0 ? overrides : null
}
