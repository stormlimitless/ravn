'use client'

import { useActionState, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import type { Filter } from '@/lib/segments/schemas'
import { FilterBuilder } from './filter-builder'
import { saveSegmentAction, segmentCountAction, type FormState } from './actions'

type Props = { initial: { id: string; name: string; filter: Filter }; lists: Array<{ id: string; name: string }>; sample: Array<{ id: string; email: string }> }

export function SegmentEditor({ initial, lists, sample }: Props) {
  const [name, setName] = useState(initial.name)
  const [filter, setFilter] = useState<Filter>(initial.filter)
  const [count, setCount] = useState<number | null>(null)
  const [state, action, pending] = useActionState<FormState, FormData>(saveSegmentAction, {})

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      const n = await segmentCountAction(JSON.stringify(filter))
      if (!cancelled) setCount(n)
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [filter])

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={initial.id} />
      <input type="hidden" name="filter" value={JSON.stringify(filter)} />
      {state.error && <Alert variant="destructive"><AlertDescription>{state.error}</AlertDescription></Alert>}
      <div className="space-y-1">
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Pro customers" required />
      </div>
      <FilterBuilder value={filter} onChange={setFilter} lists={lists} />
      <p className="text-sm" aria-live="polite">{count === null ? 'Counting…' : `${count} matching contacts`}</p>
      {sample.length > 0 && (
        <div className="text-sm text-muted-foreground">
          <p className="mb-1">Sample</p>
          <ul>{sample.map((c) => <li key={c.id}>{c.email}</li>)}</ul>
        </div>
      )}
      <Button type="submit" disabled={pending}>Save segment</Button>
    </form>
  )
}
