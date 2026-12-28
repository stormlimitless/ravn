'use client'

import { useState } from 'react'
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import type { ReviewItem } from '@/lib/campaigns/review'
import { sendCampaignAction } from './actions'

const ICONS = {
  pass: <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />,
  warn: <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />,
  fail: <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />,
}

export function ReviewList({ items }: { items: ReviewItem[] }) {
  const order = { fail: 0, warn: 1, pass: 2 }
  return (
    <ul className="space-y-3">
      {[...items].sort((a, b) => order[a.status] - order[b.status]).map((item) => (
        <li key={item.id} className="flex gap-2 text-sm">
          {ICONS[item.status]}
          <div className="min-w-0">
            <p className="font-medium">{item.title}</p>
            <p className="break-words text-muted-foreground">{item.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

type Props = { campaignId: string; recipients: number; scheduledAt: string | null; blocker: string | null; review: ReviewItem[] }

export function SendDialog({ campaignId, recipients, scheduledAt, blocker, review }: Props) {
  const [pending, setPending] = useState(false)
  const failed = review.some((r) => r.status === 'fail')
  const warnings = review.filter((r) => r.status !== 'pass')
  const verb = scheduledAt ? 'Schedule' : 'Send'
  return (
    <Dialog>
      <DialogTrigger render={<Button disabled={blocker !== null} title={blocker ?? undefined} />}>{verb}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{scheduledAt ? `Schedule for ${scheduledAt}?` : 'Send this campaign now?'}</DialogTitle>
          <DialogDescription>
            It goes to {recipients.toLocaleString()} recipient{recipients === 1 ? '' : 's'}. A sent email cannot be recalled.
          </DialogDescription>
        </DialogHeader>
        {warnings.length > 0 ? (
          <div className="max-h-80 overflow-y-auto rounded-lg border p-3">
            <ReviewList items={warnings} />
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-emerald-600" />Every pre-send check passed.</p>
        )}
        <form action={sendCampaignAction} onSubmit={() => setPending(true)}>
          <input type="hidden" name="id" value={campaignId} />
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Keep editing</DialogClose>
            <Button type="submit" disabled={failed || pending}>{pending ? `${verb.replace(/e$/, '')}ing…` : warnings.length > 0 ? `${verb} anyway` : verb}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
