'use client'

import { useRef, useState } from 'react'
import { Bold, Italic, Link2, List, ListOrdered, Underline, Unlink } from 'lucide-react'
import { safeHref } from '@/lib/campaigns/design-urls'

/**
 * Formatting for the selected text block.
 *
 * `document.execCommand` is deprecated but it is still what every browser implements for
 * contentEditable, and the alternative is a rich-text dependency for six commands. Whatever markup
 * it produces is funnelled through the same sanitizer as any other input, so the renderer never
 * sees a `<span style>` or a `<font>` even when a browser insists on emitting one.
 *
 * Clicking a button would otherwise blur the editable and drop the selection, so every control
 * suppresses mousedown and the range is restored before the command runs.
 */
export function TextToolbar({ onCommand }: { onCommand: () => void }) {
  const saved = useRef<Range | null>(null)
  const [linking, setLinking] = useState(false)
  const [href, setHref] = useState('')

  const remember = () => {
    const selection = window.getSelection()
    if (selection && selection.rangeCount > 0) saved.current = selection.getRangeAt(0).cloneRange()
  }

  const restore = () => {
    const range = saved.current
    if (!range) return
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  }

  const run = (command: string, value?: string) => {
    restore()
    document.execCommand(command, false, value)
    onCommand()
  }

  const btn = 'flex size-6 items-center justify-center rounded-md text-foreground/70 hover:bg-muted hover:text-foreground [&_svg]:size-3.5'

  return (
    <span className="flex items-center gap-0.5" onMouseDown={(e) => { remember(); e.preventDefault() }}>
      <button type="button" className={btn} aria-label="Bold" onClick={() => run('bold')}><Bold /></button>
      <button type="button" className={btn} aria-label="Italic" onClick={() => run('italic')}><Italic /></button>
      <button type="button" className={btn} aria-label="Underline" onClick={() => run('underline')}><Underline /></button>
      <button type="button" className={btn} aria-label="Bulleted list" onClick={() => run('insertUnorderedList')}><List /></button>
      <button type="button" className={btn} aria-label="Numbered list" onClick={() => run('insertOrderedList')}><ListOrdered /></button>
      <button type="button" className={btn} aria-label="Remove link" onClick={() => run('unlink')}><Unlink /></button>
      {linking ? (
        <span className="flex items-center gap-1">
          <input
            autoFocus
            value={href}
            placeholder="https://example.com"
            aria-label="Link URL"
            onMouseDown={(e) => e.stopPropagation()}
            onChange={(e) => setHref(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setLinking(false)
              if (e.key !== 'Enter') return
              e.preventDefault()
              const url = safeHref(href)
              if (url) run('createLink', url)
              setLinking(false)
              setHref('')
            }}
            className="h-6 w-44 rounded-md border px-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          />
        </span>
      ) : (
        <button type="button" className={btn} aria-label="Add link" onClick={() => setLinking(true)}><Link2 /></button>
      )}
    </span>
  )
}
