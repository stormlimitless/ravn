'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { Menu } from '@base-ui/react/menu'
import { Home, Megaphone, Workflow, Users, Palette, BarChart3, Plug, Pencil, Settings, ChevronDown } from 'lucide-react'
import { useSidebarCollapsed } from '@/components/sidebar'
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
      { href: '/audience', label: 'Audience dashboard' },
      { href: '/contacts', label: 'All contacts' },
      { href: '/lists', label: 'Lists' },
      { href: '/segments', label: 'Segments' },
      { href: '/audience/tags', label: 'Tags' },
      { href: '/forms', label: 'Signup forms' },
      { href: '/surveys', label: 'Surveys' },
      { href: '/suppressions', label: 'Unsubscribed' },
    ],
  },
  {
    type: 'group',
    label: 'Content',
    icon: Palette,
    links: [
      { href: '/content', label: 'Content studio' },
      { href: '/templates', label: 'Email templates' },
      { href: '/brand-kit', label: 'Brand kit' },
    ],
  },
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

/** Every page in the sidebar, flat, labelled with its group: what the command palette jumps to. */
export const NAV_PAGES: Array<{ href: string; label: string; group?: string }> = [
  TOP,
  ...ENTRIES.flatMap((e) => (e.type === 'link' ? [{ href: e.href, label: e.label }] : e.links.map((l) => ({ ...l, group: e.label })))),
  BOTTOM,
]

const HREFS = NAV_PAGES.map((p) => p.href)

// /audience is a prefix of /audience/tags, so prefix matching alone would light up both.
// Only the longest matching href wins.
function activeHref(pathname: string): string | undefined {
  let best: string | undefined
  for (const href of HREFS) {
    const hit = pathname === href || pathname.startsWith(`${href}/`)
    if (hit && (!best || href.length > best.length)) best = href
  }
  return best
}

function NavLink({ href, label, icon: Icon, indent }: { href: string; label: string; icon?: React.ComponentType<{ className?: string }>; indent?: boolean }) {
  const pathname = usePathname()
  const active = activeHref(pathname) === href
  const collapsed = useSidebarCollapsed()
  if (collapsed && Icon) {
    return (
      <Link
        href={href}
        aria-label={label}
        title={label}
        aria-current={active ? 'page' : undefined}
        className={cn('flex size-9 items-center justify-center rounded-md hover:bg-muted', active ? 'bg-muted text-foreground' : 'text-muted-foreground')}
      >
        <Icon className="size-4" />
      </Link>
    )
  }
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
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

const flyoutItem = 'flex w-full cursor-default items-center rounded-md px-2 py-1.5 text-sm outline-none select-none data-highlighted:bg-muted'

/** On the icon rail a group opens its pages in a menu beside it instead of expanding in place. */
function NavFlyout({ entry }: { entry: Extract<Entry, { type: 'group' }> }) {
  const active = activeHref(usePathname())
  const hasActiveChild = entry.links.some((l) => l.href === active)
  const Icon = entry.icon
  return (
    <Menu.Root>
      <Menu.Trigger
        openOnHover
        aria-label={entry.label}
        className={cn('flex size-9 items-center justify-center rounded-md hover:bg-muted data-popup-open:bg-muted', hasActiveChild ? 'bg-muted text-foreground' : 'text-muted-foreground')}
      >
        <Icon className="size-4" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="right" align="start" sideOffset={8} className="z-50">
          <Menu.Popup className="w-52 origin-(--transform-origin) rounded-lg bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/10 transition-[opacity,scale] outline-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <div className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">{entry.label}</div>
            {entry.links.map((l) => (
              <Menu.LinkItem key={l.href} className={cn(flyoutItem, l.href === active && 'font-medium')} render={<Link href={l.href} />}>
                {l.label}
              </Menu.LinkItem>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function NavGroup({ entry }: { entry: Extract<Entry, { type: 'group' }> }) {
  const pathname = usePathname()
  const active = activeHref(pathname)
  const hasActiveChild = entry.links.some((l) => l.href === active)
  // null = never toggled, so the group follows the route; once toggled it stays where you put it.
  const [open, setOpen] = useState<boolean | null>(null)
  const expanded = open ?? hasActiveChild
  const Icon = entry.icon
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!expanded)}
        className={cn(
          'flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted',
          hasActiveChild && !expanded ? 'font-medium text-foreground' : 'text-muted-foreground'
        )}
      >
        <Icon className="size-4 shrink-0" />
        <span className="flex-1 text-left">{entry.label}</span>
        <ChevronDown className={cn('size-3.5 shrink-0 transition-transform', expanded && 'rotate-180')} />
      </button>
      {expanded && (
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
  const pathname = usePathname()
  const collapsed = useSidebarCollapsed()
  if (collapsed) {
    return (
      <nav className="flex flex-col items-center gap-4">
        <Link href="/create" aria-label="Create" title="Create" className={cn('flex size-9 items-center justify-center rounded-full border hover:bg-muted', pathname === '/create' && 'bg-muted')}>
          <Pencil className="size-4" />
        </Link>
        <div className="flex flex-col items-center gap-1">
          <NavLink href={TOP.href} label={TOP.label} icon={TOP.icon} />
          {ENTRIES.map((entry) => (entry.type === 'link' ? <NavLink key={entry.href} href={entry.href} label={entry.label} icon={entry.icon} /> : <NavFlyout key={entry.label} entry={entry} />))}
        </div>
        <div className="flex flex-col items-center border-t pt-4">
          <NavLink href={BOTTOM.href} label={BOTTOM.label} icon={BOTTOM.icon} />
        </div>
      </nav>
    )
  }
  return (
    <nav className="flex flex-col gap-4">
      {/* Mailchimp's primary action sits above the nav itself, not inside it. */}
      <Link
        href="/create"
        aria-current={pathname === '/create' ? 'page' : undefined}
        className={cn(
          'flex items-center justify-center gap-2 rounded-full border px-3 py-2 text-sm font-medium hover:bg-muted',
          pathname === '/create' && 'bg-muted'
        )}
      >
        <Pencil className="size-4 shrink-0" />
        Create
      </Link>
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
