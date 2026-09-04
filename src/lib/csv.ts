const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r']

export function csvField(value: string): string {
  const guarded = FORMULA_PREFIXES.some((p) => value.startsWith(p)) ? `'${value}` : value
  return `"${guarded.replace(/"/g, '""')}"`
}
