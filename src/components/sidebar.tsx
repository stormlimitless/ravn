'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { SIDEBAR_COOKIE } from '@/lib/sidebar'
import { cn } from '@/lib/utils'

const Collapsed = createContext(false)

/** True inside the desktop sidebar while it shows icons only. The mobile drawer is always expanded. */
export function useSidebarCollapsed(): boolean {
  return useContext(Collapsed)
}

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

/**
 * The desktop shell: a 240px sidebar that collapses to a 64px rail with ⌘B or its toggle. The choice
 * is kept in a cookie so the server renders the right width and nothing shifts on load.
 */
export function SidebarLayout({ initialCollapsed, brand, sidebar, children }: { initialCollapsed: boolean; brand: React.ReactNode; sidebar: React.ReactNode; children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(initialCollapsed)

  useEffect(() => {
    document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? 'collapsed' : 'expanded'}; path=/; max-age=31536000; samesite=lax`
  }, [collapsed])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b' && !typing(e.target)) {
        e.preventDefault()
        setCollapsed((c) => !c)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose
  return (
    <div className={cn('lg:grid', collapsed ? 'lg:grid-cols-[64px_minmax(0,1fr)]' : 'lg:grid-cols-[240px_minmax(0,1fr)]')}>
      <aside data-collapsed={collapsed} className={cn('group/sidebar sticky top-0 hidden h-screen flex-col gap-6 overflow-y-auto border-r bg-background py-4 lg:flex', collapsed ? 'items-center px-2' : 'px-4')}>
        <div className={cn('flex items-center gap-2', collapsed ? 'flex-col' : 'justify-between')}>
          {brand}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (⌘B)`}
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Icon className="size-4" />
          </button>
        </div>
        <Collapsed value={collapsed}>{sidebar}</Collapsed>
      </aside>
      {children}
    </div>
  )
}
