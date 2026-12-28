'use client'

import { useMemo } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { html, htmlLanguage } from '@codemirror/lang-html'
import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import { EditorView } from '@codemirror/view'

/** Every dotted path in the data, so `{{` can offer `contact.firstName` as well as `contact`. */
export function mergeTagPaths(data: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(data).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return value && typeof value === 'object' && !Array.isArray(value) ? [path, ...mergeTagPaths(value as Record<string, unknown>, path)] : [path]
  })
}

function mergeTags(tags: string[]) {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/\{\{\s*[\w.]*$/)
    if (!match) return null
    const start = match.from + match.text.search(/[\w.]*$/)
    return {
      from: start,
      options: tags.map((tag) => ({ label: tag, type: 'variable', apply: context.state.sliceDoc(context.pos, context.pos + 2) === '}}' ? tag : `${tag}}}` })),
      validFor: /^[\w.]*$/,
    }
  }
}

const theme = EditorView.theme({
  '&': { fontSize: '12px', border: '1px solid var(--input)', borderRadius: 'var(--radius-md)', overflow: 'hidden' },
  '&.cm-focused': { outline: '2px solid color-mix(in oklab, var(--ring) 50%, transparent)', outlineOffset: '0' },
  '.cm-gutters': { background: 'var(--muted)', borderRight: '1px solid var(--border)', color: 'var(--muted-foreground)' },
  '.cm-content': { fontFamily: 'var(--font-mono, ui-monospace, monospace)' },
})

/**
 * HTML with line numbers, highlighting, tag closing and `{{` completion for the merge tags the
 * email can use. With `name` it also posts its value in a surrounding form.
 */
export function CodeEditor({ value, onChange, name, tags = [], height = '420px', label, id }: { value: string; onChange: (value: string) => void; name?: string; tags?: string[]; height?: string; label: string; id?: string }) {
  const extensions = useMemo(() => [html(), htmlLanguage.data.of({ autocomplete: mergeTags(tags) }), EditorView.lineWrapping, EditorView.contentAttributes.of({ 'aria-label': label }), theme], [tags, label])
  return (
    <div id={id}>
      <CodeMirror value={value} onChange={onChange} height={height} extensions={extensions} basicSetup={{ foldGutter: true, highlightActiveLine: false }} />
      {name !== undefined && <input type="hidden" name={name} value={value} />}
    </div>
  )
}
