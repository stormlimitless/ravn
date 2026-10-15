/**
 * URL guards shared by the design renderer and the rich-text sanitizer. They live apart from
 * `design.ts` only so the sanitizer can use them without the two modules importing each other.
 */

/**
 * What a browser will see once it has parsed the value, which is not what the string looks like.
 *
 * The URL spec has parsers remove every ASCII tab, newline and carriage return *anywhere* in a URL
 * and strip leading C0 controls and spaces. So `java<TAB>script:alert(1)` is schemeless to a naive
 * regex and `javascript:` to Chrome. Everything below tests the stripped form, and returns it, so
 * the string that is stored is the one that was vetted.
 */
function asParsed(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim()
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i

/**
 * Link targets are author input that ends up in an `href`. Anything carrying a scheme has to be one
 * of the four that make sense in an inbox — `javascript:` and `data:` never do. Schemeless values
 * pass through so `{{unsubscribeUrl}}` and other merge tags still work.
 */
export function safeHref(value: unknown): string {
  if (typeof value !== 'string') return ''
  const v = asParsed(value).slice(0, 2000)
  if (!v) return ''
  if (SCHEME.test(v)) return /^(https?|mailto|tel):/i.test(v) ? v : ''
  return v
}

/** Image sources additionally allow inline `data:image/…`, which is what `placeholderImage` returns. */
export function safeSrc(value: unknown): string {
  if (typeof value !== 'string') return ''
  const v = asParsed(value).slice(0, 100_000)
  if (!v) return ''
  if (/^data:image\//i.test(v)) return v
  if (SCHEME.test(v)) return /^https?:/i.test(v) ? v : ''
  return v
}

export function assetUrl(baseUrl: string, assetId: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/api/assets/${encodeURIComponent(assetId)}`
}
