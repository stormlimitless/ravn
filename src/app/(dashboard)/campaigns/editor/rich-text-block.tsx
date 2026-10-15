'use client'

import { useEffect, useRef } from 'react'
import { sanitizeInline, textToInline } from '@/lib/campaigns/rich-text'

/**
 * Text is edited where it is read, on the canvas, rather than in a sidebar field.
 *
 * The DOM owns the text while the caret is in it: React never writes `innerHTML` back into a
 * focused element, because replacing the node's children would collapse the selection on every
 * keystroke. State is still updated on each input — sanitized, so what the document holds is only
 * ever markup the renderer is willing to emit — and the DOM is re-synced when focus is elsewhere
 * (an undo, a template change, a block duplicated).
 */
export function RichTextBlock({
  html,
  text,
  placeholder,
  style,
  onChange,
  onEditing,
}: {
  html: string
  text: string
  placeholder: string
  style: React.CSSProperties
  onChange: (html: string) => void
  onEditing: (editing: boolean) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const value = html || textToInline(text)

  useEffect(() => {
    const el = ref.current
    if (!el || el === document.activeElement) return
    if (el.innerHTML !== value) el.innerHTML = value
  }, [value])

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={placeholder}
      data-placeholder={placeholder}
      onFocus={() => onEditing(true)}
      onBlur={() => {
        onEditing(false)
        onChange(sanitizeInline(ref.current?.innerHTML ?? ''))
      }}
      onInput={() => onChange(sanitizeInline(ref.current?.innerHTML ?? ''))}
      onPaste={(e) => {
        // Paste through the same allow-list, so what lands in the DOM is what the email can carry.
        e.preventDefault()
        const clip = e.clipboardData
        const clean = sanitizeInline(clip.getData('text/html') || textToInline(clip.getData('text/plain')))
        document.execCommand('insertHTML', false, clean)
      }}
      style={style}
      className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/40 empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]"
    />
  )
}
