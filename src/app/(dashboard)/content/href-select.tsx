'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** Each option carries the URL it leads to, computed on the server, so no query state lives here. */
export type HrefOption = { value: string; label: string; href: string }

/**
 * A select that navigates instead of submitting. The options and hrefs are built server-side,
 * which keeps the URL-state helpers (and the prisma-backed sort contract they import) out of
 * the client bundle.
 */
export function HrefSelect({
  value,
  options,
  placeholder,
  label,
  size,
  className,
  disabled,
}: {
  value: string
  options: HrefOption[]
  /** Shown in the trigger while `value` is '' — that is how the "Filter"/"Folder" pills read. */
  placeholder?: string
  label: string
  size?: 'sm' | 'default'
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
      <SelectTrigger size={size} className={className} aria-label={label}>
        <SelectValue>{(v: string | null) => (v ? (options.find((o) => o.value === v)?.label ?? placeholder) : (placeholder ?? '')) }</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
