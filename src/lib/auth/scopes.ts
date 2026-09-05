export const API_SCOPES = ['read', 'send', 'write'] as const

export type ApiScope = (typeof API_SCOPES)[number]

// A key created before scopes existed has an empty array; treating that as full access keeps running installations working.
export function hasScope(granted: string[], required: ApiScope): boolean {
  return granted.length === 0 || granted.includes(required)
}
