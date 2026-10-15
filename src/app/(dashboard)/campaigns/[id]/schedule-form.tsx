'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { saveScheduleSectionAction } from './actions'

// A datetime-local input carries no zone, so the browser converts the chosen moment to an ISO
// instant; reading the naive string on the server would silently use the server's timezone instead.
export function ScheduleForm({ campaignId, scheduledAt }: { campaignId: string; scheduledAt: string }) {
  const [mode, setMode] = useState<'now' | 'later'>(scheduledAt ? 'later' : 'now')
  const [local, setLocal] = useState(scheduledAt)

  return (
    <form action={saveScheduleSectionAction} className="space-y-4">
      <input type="hidden" name="id" value={campaignId} />
      <input type="hidden" name="sendMode" value={mode} />
      <input type="hidden" name="scheduledAtIso" value={local ? new Date(local).toISOString() : ''} />
      <div className="flex flex-col gap-2 text-sm">
        <label className="flex items-center gap-2"><input type="radio" checked={mode === 'now'} onChange={() => setMode('now')} /> Send immediately when you press Send</label>
        <label className="flex items-center gap-2"><input type="radio" checked={mode === 'later'} onChange={() => setMode('later')} /> Schedule for a specific time</label>
      </div>
      {mode === 'later' && (
        <div className="space-y-1">
          <Label htmlFor="scheduledAtLocal">Send time</Label>
          <Input id="scheduledAtLocal" type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} className="w-60" required />
        </div>
      )}
      <div className="flex gap-2 pt-1">
        <Button type="submit" disabled={mode === 'later' && !local}>Save</Button>
        <Link href={`/campaigns/${campaignId}`} className={buttonVariants({ variant: 'outline' })}>Cancel</Link>
      </div>
    </form>
  )
}
