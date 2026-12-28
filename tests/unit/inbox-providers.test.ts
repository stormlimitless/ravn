import { expect, test } from 'vitest'
import { inboxProviderOf } from '@/lib/campaigns/inbox-providers'

test('maps consumer domains to their provider', () => {
  const cases: Record<string, string> = {
    'gmail.com': 'Gmail',
    'GoogleMail.com': 'Gmail',
    'outlook.com': 'Outlook',
    'hotmail.co.uk': 'Outlook',
    'hotmail.no': 'Outlook',
    'live.com': 'Outlook',
    'msn.com': 'Outlook',
    'yahoo.com': 'Yahoo',
    'yahoo.com.br': 'Yahoo',
    'ymail.com': 'Yahoo',
    'rocketmail.com': 'Yahoo',
    'icloud.com': 'iCloud',
    'me.com': 'iCloud',
    'mac.com': 'iCloud',
    'proton.me': 'Proton',
    'protonmail.com': 'Proton',
    'pm.me': 'Proton',
  }
  for (const [domain, provider] of Object.entries(cases)) expect(inboxProviderOf(domain), domain).toBe(provider)
})

test('everything else is Other', () => {
  for (const domain of ['acme.io', 'live.acme.com', 'mail.yahoo.example.org', 'gmail.acme.com', 'yahoo', '', 'constructor']) expect(inboxProviderOf(domain), domain).toBe('Other')
})
