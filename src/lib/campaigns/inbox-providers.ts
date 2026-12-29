import { prisma } from '@/lib/db/prisma'

export type InboxProvider = 'Gmail' | 'Outlook' | 'Yahoo' | 'iCloud' | 'Proton' | 'Other'

const BY_DOMAIN: Record<string, InboxProvider> = {
  'gmail.com': 'Gmail',
  'googlemail.com': 'Gmail',
  'msn.com': 'Outlook',
  'ymail.com': 'Yahoo',
  'rocketmail.com': 'Yahoo',
  'icloud.com': 'iCloud',
  'me.com': 'iCloud',
  'mac.com': 'iCloud',
  'proton.me': 'Proton',
  'pm.me': 'Proton',
  'protonmail.com': 'Proton',
  'protonmail.ch': 'Proton',
}

// Microsoft and Yahoo run the same service under many country domains: hotmail.co.uk, live.no, yahoo.com.br.
const BY_FIRST_LABEL: Record<string, InboxProvider> = { outlook: 'Outlook', hotmail: 'Outlook', live: 'Outlook', yahoo: 'Yahoo' }

/** Only the consumer domains: a company on Google Workspace or Microsoft 365 counts as Other. */
export function inboxProviderOf(domain: string): InboxProvider {
  const d = domain.toLowerCase()
  if (Object.hasOwn(BY_DOMAIN, d)) return BY_DOMAIN[d]
  const [first, ...suffix] = d.split('.')
  // The label must be followed by a country or generic suffix only, so live.acme.com stays Other.
  const countrySuffix = suffix.length >= 1 && suffix.length <= 2 && suffix.every((l) => l.length >= 2 && l.length <= 3)
  return countrySuffix && Object.hasOwn(BY_FIRST_LABEL, first) ? BY_FIRST_LABEL[first] : 'Other'
}

export type ProviderStats = { provider: InboxProvider; sent: number; delivered: number; opened: number; clicked: number; bounced: number; complained: number }

const COUNTS = ['sent', 'delivered', 'opened', 'clicked', 'bounced', 'complained'] as const

/** Providers with at least one sent message, most sent first, Other last. */
export async function getProviderStats(organizationId: string, campaignId: string): Promise<ProviderStats[]> {
  const rows = await prisma.$queryRaw<Array<Omit<ProviderStats, 'provider'> & { domain: string }>>`
    SELECT lower(split_part(m."to"[1], '@', 2)) AS domain,
           COUNT(*) FILTER (WHERE m.state IN ('sent', 'delivered', 'bounced', 'complained'))::int AS sent,
           COUNT(*) FILTER (WHERE m.state = 'delivered')::int AS delivered,
           COUNT(*) FILTER (WHERE m.state = 'bounced')::int AS bounced,
           COUNT(*) FILTER (WHERE m.state = 'complained')::int AS complained,
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "MessageEvent" e WHERE e."messageId" = m.id AND e.type = 'open' AND NOT e.automated))::int AS opened,
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "MessageEvent" e WHERE e."messageId" = m.id AND e.type = 'click' AND NOT e.automated))::int AS clicked
    FROM "Message" m
    WHERE m."organizationId" = ${organizationId}
      AND m."campaignId" = ${campaignId}
    GROUP BY 1`
  const byProvider = new Map<InboxProvider, ProviderStats>()
  for (const { domain, ...counts } of rows) {
    const provider = inboxProviderOf(domain)
    const acc = byProvider.get(provider) ?? { provider, sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0 }
    for (const key of COUNTS) acc[key] += counts[key]
    byProvider.set(provider, acc)
  }
  return [...byProvider.values()]
    .filter((p) => p.sent > 0)
    .sort((a, b) => Number(a.provider === 'Other') - Number(b.provider === 'Other') || b.sent - a.sent)
}
