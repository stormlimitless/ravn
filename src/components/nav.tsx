'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

const LINKS = [
  { href: '/overview', label: 'Overview' },
  { href: '/templates', label: 'Templates' },
  { href: '/contacts', label: 'Contacts' },
  { href: '/lists', label: 'Lists' },
  { href: '/segments', label: 'Segments' },
  { href: '/campaigns', label: 'Campaigns' },
  { href: '/automations', label: 'Automations' },
  { href: '/webhooks', label: 'Webhooks' },
  { href: '/events', label: 'Events' },
  { href: '/messages', label: 'Messages' },
  { href: '/suppressions', label: 'Suppressions' },
  { href: '/api-keys', label: 'API keys' },
  { href: '/ses', label: 'Amazon SES' },
  { href: '/settings', label: 'Settings' },
]

export function Nav() {
  const pathname = usePathname()
  return (
    <nav className="flex flex-col gap-1">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className={cn('rounded-md px-3 py-2 text-sm hover:bg-muted', pathname.startsWith(l.href) && 'bg-muted font-medium')}>
          {l.label}
        </Link>
      ))}
    </nav>
  )
}
