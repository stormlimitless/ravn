'use client'

import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { createFromCatalogAction } from '../actions'

/**
 * Open purely because `?preview=<id>` is in the URL, so the preview is shareable and the HTML for
 * exactly one template crosses to the client. Closing navigates back to the grid.
 *
 * The rendered email is isolated the same way the thumbnails are: a `sandbox=""` srcDoc iframe,
 * never dangerouslySetInnerHTML into the dashboard.
 */
export function TemplatePreviewDialog({
  id,
  name,
  subject,
  html,
  branded,
  closeHref,
  back,
}: {
  id: string
  name: string
  subject: string
  html: string
  branded: boolean
  closeHref: string
  back: string
}) {
  const router = useRouter()
  return (
    <Dialog open onOpenChange={(open) => { if (!open) router.push(closeHref) }}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>Subject: {subject}</DialogDescription>
        </DialogHeader>
        <iframe title={`${name} preview`} sandbox="" srcDoc={html} className="h-[55vh] w-full rounded border bg-white" />
        <DialogFooter className="items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">{branded ? 'Your brand kit colours and fonts are applied.' : 'Uses the template’s own colours. Apply your brand kit from the toolbar.'}</p>
          <form action={createFromCatalogAction} className="flex items-center gap-2">
            <input type="hidden" name="catalogId" value={id} />
            <input type="hidden" name="brand" value={branded ? '1' : '0'} />
            <input type="hidden" name="back" value={back} />
            <Button type="submit">Use this template</Button>
          </form>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
