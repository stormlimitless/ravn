'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

/** Each option carries the URL it leads to, computed on the server, so no query state lives here. */
export type FilterOption = { value: string; label: string; href: string }

/**
 * A select that navigates instead of submitting. Options and hrefs are built server-side, which
 * keeps the URL-state helpers — and the prisma-backed sort contracts they import — out of the
 * client bundle.
 *
 * Two readings of the same control: with `prefix` the trigger reads `Type: All`, the way Mailchimp
 * labels its list pills; with `placeholder` it reads the chosen option, or the placeholder while
 * nothing is chosen.
 */
export function FilterSelect({
  value,
  options,
  prefix,
  placeholder,
  label,
  size = 'sm',
  className,
  disabled,
}: {
  value: string
  options: FilterOption[]
  prefix?: string
  placeholder?: string
  /** Accessible name; defaults to the prefix, which is already a description of the control. */
  label?: string
  size?: 'sm' | 'default'
  className?: string
  disabled?: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const labelOf = (v: string | null) => options.find((o) => o.value === (v ?? ''))?.label
  return (
    <Select
      value={value}
      disabled={disabled || pending}
      onValueChange={(next) => {
        const hit = options.find((o) => o.value === next)
        if (hit) start(() => router.push(hit.href))
      }}
    >
      <SelectTrigger size={size} aria-label={label ?? prefix} className={cn(prefix && 'rounded-full px-3', className)}>
        <SelectValue>
          {(v: string | null) => (prefix ? `${prefix}: ${labelOf(v) ?? options[0]?.label ?? ''}` : (labelOf(v) ?? placeholder ?? ''))}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
