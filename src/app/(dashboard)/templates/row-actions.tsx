'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { deleteTemplateAction, duplicateTemplateAction } from './actions'

/**
 * Mailchimp's row control: an Edit button welded to a caret that opens the rest. The menu items are
 * real forms posting to server actions, so they work the same with or without the dropdown open.
 */
export function RowActions({ slug, name, back }: { slug: string; name: string; back: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative shrink-0">
      <div className="flex items-stretch">
        <Button render={<Link href={`/templates/${slug}`} />} nativeButton={false} variant="outline" size="sm" className="rounded-r-none">Edit</Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`More actions for ${name}`}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="-ml-px rounded-l-none px-1.5"
        >
          <ChevronDown />
        </Button>
      </div>
      {open && (
        <>
          {/* Click-away target: a menu that cannot be dismissed is worse than no menu. */}
          <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-1 w-44 rounded-lg border bg-popover p-1 shadow-md">
            <form action={duplicateTemplateAction}>
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="back" value={back} />
              <button type="submit" className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted">Duplicate</button>
            </form>
            <form action={deleteTemplateAction}>
              <input type="hidden" name="slug" value={slug} />
              <button type="submit" className="w-full rounded-md px-2 py-1.5 text-left text-sm text-destructive hover:bg-destructive/10">Delete</button>
            </form>
          </div>
        </>
      )}
    </div>
  )
}
