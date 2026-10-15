'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

/** Each option carries the URL it leads to, computed on the server, so no query state lives here. */
export type FilterOption = { value: string; label: string; href: string }

/**
 * A filter pill that navigates instead of submitting. Options and hrefs are built server-side,
 * which keeps the URL-state helpers — and the prisma-backed sort contract they import — out of
 * the client bundle.
 */
export function FilterSelect({
  prefix,
  value,
  options,
  className,
  disabled,
}: {
  /** Rendered in the trigger as `Type: All`, the way Mailchimp labels its pills. */
  prefix: string
  value: string
  options: FilterOption[]
  className?: string
  disabled?: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <Select
      value={value}
      disabled={disabled || pending}
      onValueChange={(next) => {
        const hit = options.find((o) => o.value === next)
        if (hit) start(() => router.push(hit.href))
      }}
    >
      <SelectTrigger size="sm" aria-label={prefix} className={cn('rounded-full px-3', className)}>
        <SelectValue>{(v: string | null) => `${prefix}: ${options.find((o) => o.value === (v ?? ''))?.label ?? options[0]?.label ?? ''}`}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
