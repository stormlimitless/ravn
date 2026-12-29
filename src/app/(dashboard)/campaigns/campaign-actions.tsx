'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Archive, ArchiveRestore, ChevronDown, Trash2 } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { archiveCampaignAction, deleteCampaignAction, unarchiveCampaignAction } from './actions'

export type RowActions = { id: string; name: string; label: string; href: string; canArchive: boolean; canUnarchive: boolean; canDelete: boolean }

function MenuForm({ action, id, children }: { action: (formData: FormData) => void | Promise<void>; id: string; children: React.ReactNode }) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted">{children}</button>
    </form>
  )
}

/**
 * Mailchimp's split button: the primary half is the one thing you most likely came to do, and the
 * caret holds the rest. Which label the primary half gets is decided by the caller from the state.
 */
export function CampaignActions({ row }: { row: RowActions }) {
  const [menu, setMenu] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const hasMenu = row.canArchive || row.canUnarchive || row.canDelete

  return (
    <div className="relative inline-flex justify-end">
      <div className="flex items-stretch">
        <Link href={row.href} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), `border-primary text-primary hover:bg-primary/5 hover:text-primary ${hasMenu ? 'rounded-l-full rounded-r-none' : 'rounded-full'}`)}>{row.label}</Link>
        {hasMenu && (
          <Button size="sm" variant="outline" aria-label={`More actions for ${row.name}`} aria-expanded={menu} onClick={() => setMenu((v) => !v)} className="-ml-px rounded-l-none rounded-r-full border-primary px-1.5 text-primary hover:bg-primary/5 hover:text-primary">
            <ChevronDown />
          </Button>
        )}
      </div>
      {menu && (
        <>
          {/* Clicking anywhere else closes the menu without the row's links swallowing the click. */}
          <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(false)} />
          <div className="absolute top-full right-0 z-20 mt-1 w-44 rounded-lg border bg-popover p-1 shadow-md">
            {row.canArchive && <MenuForm action={archiveCampaignAction} id={row.id}><Archive className="size-4" />Archive</MenuForm>}
            {row.canUnarchive && <MenuForm action={unarchiveCampaignAction} id={row.id}><ArchiveRestore className="size-4" />Unarchive</MenuForm>}
            {row.canDelete && (
              <button type="button" onClick={() => { setMenu(false); setConfirm(true) }} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-destructive hover:bg-destructive/10">
                <Trash2 className="size-4" />Delete
              </button>
            )}
          </div>
        </>
      )}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete “{row.name}”?</DialogTitle>
            <DialogDescription>This removes the campaign and its draft content for good. Reports for campaigns that already sent are never deleted.</DialogDescription>
          </DialogHeader>
          <DialogFooter showCloseButton>
            <form action={deleteCampaignAction}>
              <input type="hidden" name="id" value={row.id} />
              <Button type="submit" variant="destructive" className="w-full sm:w-auto">Delete campaign</Button>
            </form>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
