'use client'

import { useId, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { expandHex } from '@/lib/brand/contrast'

/**
 * A hex text field and a native swatch picker kept in sync. Only the text field carries the
 * form `name`, so a typed `#abc` submits as typed while the picker still shows something.
 */
export function ColorField({ name, label, defaultValue = '#241f6d' }: { name: string; label: string; defaultValue?: string }) {
  const id = useId()
  const [value, setValue] = useState(defaultValue)
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          // <input type="color"> only accepts six digits, so a half-typed value falls back.
          value={expandHex(value) ?? '#000000'}
          onChange={(e) => setValue(e.target.value)}
          className="size-8 shrink-0 cursor-pointer rounded-md border bg-background p-0.5"
        />
        <Input id={id} name={name} value={value} onChange={(e) => setValue(e.target.value)} className="w-28 font-mono" placeholder="#181548" required />
      </div>
    </div>
  )
}
