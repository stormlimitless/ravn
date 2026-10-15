import Link from 'next/link'
import { cn } from '@/lib/utils'

export type Tab = { href: string; label: string; active: boolean }

/** The underlined tab row both template pages sit under. Links, so the view stays shareable. */
export function TabStrip({ items, className }: { items: Tab[]; className?: string }) {
  return (
    <nav className={cn('mb-5 flex items-center gap-6 border-b', className)}>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? 'page' : undefined}
          className={cn('-mb-px border-b-2 pb-3 text-sm font-medium', item.active ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  )
}
