/**
 * The built-in template catalog: static, product-owned stock templates that get cloned into an
 * org when someone picks one. Nothing here is a database row.
 *
 * This barrel re-exports the prisma-free modules only. `./brand-kit` and `./saved` reach the
 * database and must be imported directly from server code.
 */
export * from './types'
export * from './catalog'
export { DEFAULT_THEME, brandThemeOverrides, theme, type CatalogTheme } from './theme'
export { CATALOG_DEFINITIONS, type CatalogDefinition } from './definitions'
