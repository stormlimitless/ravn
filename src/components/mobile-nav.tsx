'use client'

import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { Menu, X } from 'lucide-react'

/** Below the lg breakpoint the sidebar becomes a top bar with a menu button that slides it in. */
export function MobileNav({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  const pathname = usePathname()
  // Remembering where the menu was opened closes it by itself once a link navigates away.
  const [openOn, setOpenOn] = useState<string | null>(null)
  return (
    <Dialog.Root open={openOn === pathname} onOpenChange={(open) => setOpenOn(open ? pathname : null)}>
      <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur lg:hidden">
        <Dialog.Trigger aria-label="Open menu" className="-ml-2 flex size-10 items-center justify-center rounded-md hover:bg-muted">
          <Menu className="size-5" />
        </Dialog.Trigger>
        {title}
      </header>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/30 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 lg:hidden" />
        <Dialog.Popup
          aria-label="Menu"
          className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col gap-6 overflow-y-auto bg-background p-4 shadow-xl transition-transform duration-200 outline-none data-ending-style:-translate-x-full data-starting-style:-translate-x-full lg:hidden"
        >
          <Dialog.Close aria-label="Close menu" className="absolute top-3 right-3 flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
            <X className="size-4" />
          </Dialog.Close>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
