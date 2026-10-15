/** `#` followed by 3 or 6 hex digits — the only color shape the brand kit stores. */
export const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** Expands `#abc` to `#aabbcc` and lowercases it; null when the string is not a hex color. */
export function expandHex(hex: string): string | null {
  const trimmed = hex.trim().toLowerCase()
  if (!HEX_COLOR.test(trimmed)) return null
  if (trimmed.length === 7) return trimmed
  const [, r, g, b] = trimmed
  return `#${r}${r}${g}${g}${b}${b}`
}

function linear(byte: number): number {
  const srgb = byte / 255
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
}

/** WCAG 2.1 relative luminance, 0 (black) to 1 (white). Unparseable input reads as black. */
export function relativeLuminance(hex: string): number {
  const full = expandHex(hex)
  if (!full) return 0
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16))
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

// White and black tie at a luminance of 0.179, where 1.05/(L+0.05) meets (L+0.05)/0.05.
// Above it black contrasts better, below it white does — so a label picked this way stays
// readable on #181548 and on #fefefe alike.
export function readableTextColor(hex: string): string {
  return relativeLuminance(hex) > 0.179 ? '#111111' : '#ffffff'
}
