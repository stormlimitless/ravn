'use client'

import { useSyncExternalStore } from 'react'
import Link from 'next/link'
import { Menu } from '@base-ui/react/menu'
import { ChevronsUpDown, KeyRound, LogOut, Monitor, Moon, Settings, Sun, Users } from 'lucide-react'
import { useSidebarCollapsed } from '@/components/sidebar'
import { cn } from '@/lib/utils'

type Theme = 'light' | 'dark' | 'system'
const THEMES: Array<{ value: Theme; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]
const CHANGE = 'ravn:theme'

function readTheme(): Theme {
  const t = localStorage.getItem('theme')
  return t === 'dark' || t === 'system' ? t : 'light'
}

function setTheme(theme: Theme) {
  localStorage.setItem('theme', theme)
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  window.dispatchEvent(new Event(CHANGE))
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE, onChange)
  return () => window.removeEventListener(CHANGE, onChange)
}

function initials(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? email).slice(0, 1)).toUpperCase()
}

const item = 'flex w-full cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-highlighted:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground'

export function AccountMenu({ name, email, signOut }: { name: string; email: string; signOut: () => Promise<void> }) {
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'light' as Theme)
  const collapsed = useSidebarCollapsed()
  return (
    <Menu.Root>
      <Menu.Trigger aria-label="Account menu" className={cn('flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left hover:bg-muted data-popup-open:bg-muted', collapsed && 'justify-center')}>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold ring-1 ring-border">{initials(name, email)}</span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm leading-tight font-medium">{name || email}</span>
              <span className="block truncate text-xs leading-tight text-muted-foreground">{email}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
          </>
        )}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side={collapsed ? 'right' : 'top'} align={collapsed ? 'end' : 'start'} sideOffset={6} className="z-50">
          <Menu.Popup className="w-60 origin-(--transform-origin) rounded-lg bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/10 transition-[opacity,scale] outline-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <div className="px-2 py-1.5">
              <p className="truncate text-sm font-medium">{name || email}</p>
              <p className="truncate text-xs text-muted-foreground">{email}</p>
            </div>
            <Menu.Separator className="my-1 h-px bg-border" />
            <Menu.LinkItem className={item} render={<Link href="/settings" />}><Settings /> Settings</Menu.LinkItem>
            <Menu.LinkItem className={item} render={<Link href="/settings?tab=team" />}><Users /> Team</Menu.LinkItem>
            <Menu.LinkItem className={item} render={<Link href="/api-keys" />}><KeyRound /> API keys</Menu.LinkItem>
            <Menu.Separator className="my-1 h-px bg-border" />
            <Menu.Group>
              <Menu.GroupLabel className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground">Theme</Menu.GroupLabel>
              <div role="presentation" className="mx-1 mb-1 grid grid-cols-3 gap-1 rounded-md bg-muted p-0.5">
                {THEMES.map(({ value, label, icon: Icon }) => (
                  <Menu.Item
                    key={value}
                    closeOnClick={false}
                    onClick={() => setTheme(value)}
                    aria-pressed={theme === value}
                    className={cn('flex cursor-default items-center justify-center gap-1 rounded px-1.5 py-1 text-xs outline-none data-highlighted:ring-1 data-highlighted:ring-ring', theme === value ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground')}
                  >
                    <Icon className="size-3.5" /> {label}
                  </Menu.Item>
                ))}
              </div>
            </Menu.Group>
            <Menu.Separator className="my-1 h-px bg-border" />
            <form action={signOut}>
              <Menu.Item className={item} closeOnClick={false} render={<button type="submit" />} nativeButton><LogOut /> Sign out</Menu.Item>
            </form>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
