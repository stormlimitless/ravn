'use client'

import { useEffect, useState } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

type Preview = { subject: string; html: string; text: string; warnings: string[] } | { error: string } | null

export function LivePreview({ subject, html, text, data, height = 520 }: { subject: string; html: string; text: string | null; data: Record<string, unknown>; height?: number }) {
  const [preview, setPreview] = useState<Preview>(null)
  const dataKey = JSON.stringify(data)

  useEffect(() => {
    const controller = new AbortController()
    const handle = setTimeout(async () => {
      try {
        const res = await fetch('/api/internal/templates/preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subject, html, text, data: JSON.parse(dataKey) }), signal: controller.signal })
        const body = await res.json()
        if (!controller.signal.aborted) setPreview(body)
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return
        if (!controller.signal.aborted) setPreview({ error: 'Preview request failed.' })
      }
    }, 400)
    return () => {
      clearTimeout(handle)
      controller.abort()
    }
  }, [subject, html, text, dataKey])

  return (
    <div className="space-y-4">
      <Tabs defaultValue="html">
        <TabsList><TabsTrigger value="html">Preview</TabsTrigger><TabsTrigger value="text">Text</TabsTrigger></TabsList>
        <TabsContent value="html">
          {preview && 'error' in preview ? (
            <p className="text-sm text-destructive">{preview.error}</p>
          ) : (
            <>
              <p className="text-sm mb-2"><span className="text-muted-foreground">Subject:</span> {preview?.subject}</p>
              <iframe title="preview" sandbox="" srcDoc={preview?.html ?? ''} className="w-full rounded border bg-white" style={{ height }} />
            </>
          )}
        </TabsContent>
        <TabsContent value="text"><pre className="text-xs whitespace-pre-wrap rounded border p-3 overflow-auto" style={{ height: height + 40 }}>{preview && 'text' in preview ? preview.text : ''}</pre></TabsContent>
      </Tabs>
      {preview && 'warnings' in preview && preview.warnings.length > 0 && (
        <ul className="text-xs text-amber-700 list-disc pl-4">{preview.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
      )}
    </div>
  )
}
