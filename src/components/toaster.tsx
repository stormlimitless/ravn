'use client'

import { useSyncExternalStore } from 'react'
import { Toaster as Sonner } from 'sonner'

// Follows the class the theme menu sets on <html>, not the OS setting.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}

export function Toaster() {
  const dark = useSyncExternalStore(subscribe, () => document.documentElement.classList.contains('dark'), () => false)
  return <Sonner theme={dark ? 'dark' : 'light'} position="bottom-right" closeButton toastOptions={{ classNames: { toast: 'font-sans' } }} />
}
