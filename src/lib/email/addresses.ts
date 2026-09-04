export function domainOf(address: string): string {
  return address.slice(address.lastIndexOf('@') + 1).toLowerCase()
}

export function addressMatchesIdentity(address: string, identity: { type: 'domain' | 'email'; value: string }): boolean {
  const value = identity.value.toLowerCase()
  if (identity.type === 'email') return address.toLowerCase() === value
  const domain = domainOf(address)
  return domain === value || domain.endsWith(`.${value}`)
}
