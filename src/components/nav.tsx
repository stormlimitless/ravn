'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import {
  Home,
  Megaphone,
  Workflow,
  Users,
  FileText,
  BarChart3,
  Plug,
  Settings,
  ChevronDown,
} from 'lucide-react'
import { cn } from '@/lib/utils'

type Link_ = { href: string; label: string }
type Entry =
  | { type: 'link'; href: string; label: string; icon: React.ComponentType<{ className?: string }> }
  | { type: 'group'; label: string; icon: React.ComponentType<{ className?: string }>; links: Link_[] }

const TOP = { href: '/overview', label: 'Overview', icon: Home }

const ENTRIES: Entry[] = [
  { type: 'link', href: '/campaigns', label: 'Campaigns', icon: Megaphone },
  { type: 'link', href: '/automations', label: 'Automations', icon: Workflow },
  {
    type: 'group',
    label: 'Audience',
    icon: Users,
    links: [
      { href: '/contacts', label: 'Contacts' },
      { href: '/lists', label: 'Lists' },
      { href: '/segments', label: 'Segments' },
      { href: '/suppressions', label: 'Suppressions' },
    ],
  },
  { type: 'link', href: '/templates', label: 'Templates', icon: FileText },
  {
    type: 'group',
    label: 'Analytics',
    icon: BarChart3,
    links: [
      { href: '/events', label: 'Events' },
      { href: '/messages', label: 'Messages' },
    ],
  },
  {
    type: 'group',
    label: 'Integrations',
    icon: Plug,
    links: [
      { href: '/webhooks', label: 'Webhooks' },
      { href: '/api-keys', label: 'API keys' },
      { href: '/ses', label: 'Amazon SES' },
    ],
  },
]

const BOTTOM = { href: '/settings', label: 'Settings', icon: Settings }

function isActive(pathname: string, href: string) {
  return pathname.startsWith(href)
}

function NavLink({ href, label, icon: Icon, indent }: { href: string; label: string; icon?: React.ComponentType<{ className?: string }>; indent?: boolean }) {
  const pathname = usePathname()
  const active = isActive(pathname, href)
  return (
    <Link
      href={href}
      className={cn(
        'flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted',
        indent && 'py-1.5 pl-9 text-[0.8rem]',
        active && 'bg-muted font-medium text-foreground',
        !active && 'text-muted-foreground'
      )}
    >
      {Icon && <Icon className="size-4 shrink-0" />}
      {label}
    </Link>
  )
}

function NavGroup({ entry }: { entry: Extract<Entry, { type: 'group' }> }) {
  const pathname = usePathname()
  const hasActiveChild = entry.links.some((l) => isActive(pathname, l.href))
  const [open, setOpen] = useState(hasActiveChild)
  const Icon = entry.icon
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted',
          hasActiveChild && !open ? 'font-medium text-foreground' : 'text-muted-foreground'
        )}
      >
        <Icon className="size-4 shrink-0" />
        <span className="flex-1 text-left">{entry.label}</span>
        <ChevronDown className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="mt-0.5 flex flex-col gap-0.5">
          {entry.links.map((l) => (
            <NavLink key={l.href} href={l.href} label={l.label} indent />
          ))}
        </div>
      )}
    </div>
  )
}

export function Nav() {
  return (
    <nav className="flex flex-col gap-4">
      <NavLink href={TOP.href} label={TOP.label} icon={TOP.icon} />
      <div className="flex flex-col gap-0.5">
        {ENTRIES.map((entry) =>
          entry.type === 'link' ? (
            <NavLink key={entry.href} href={entry.href} label={entry.label} icon={entry.icon} />
          ) : (
            <NavGroup key={entry.label} entry={entry} />
          )
        )}
      </div>
      <div className="mt-auto flex flex-col gap-0.5 border-t pt-4">
        <NavLink href={BOTTOM.href} label={BOTTOM.label} icon={BOTTOM.icon} />
      </div>
    </nav>
  )
}
