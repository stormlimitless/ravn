'use client'

import { useActionState, useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { createTemplateAction, deleteTemplateAction, sendTestAction, updateTemplateAction, type FormState } from './actions'

type Initial = { slug: string; name: string; subject: string; html: string; text: string; sampleData: string }
type Version = { version: number; subject: string; createdAt: string }
type Preview = { subject: string; html: string; text: string; warnings: string[] } | { error: string } | null

export function TemplateEditor({ mode, initial, versions = [] }: { mode: 'create' | 'edit'; initial: Initial; versions?: Version[] }) {
  const [form, setForm] = useState(initial)
  const [preview, setPreview] = useState<Preview>(null)
  const [state, action, pending] = useActionState<FormState, FormData>(mode === 'create' ? createTemplateAction : updateTemplateAction, {})
  const [testState, testAction, testPending] = useActionState<FormState, FormData>(sendTestAction, {})

  useEffect(() => {
    const controller = new AbortController()
    const handle = setTimeout(async () => {
      let data: unknown = {}
      try {
        data = form.sampleData.trim() ? JSON.parse(form.sampleData) : {}
      } catch {
        if (!controller.signal.aborted) setPreview({ error: 'Sample data is not valid JSON.' })
        return
      }
      try {
        const res = await fetch('/api/internal/templates/preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subject: form.subject, html: form.html, text: form.text || null, data }), signal: controller.signal })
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
  }, [form.subject, form.html, form.text, form.sampleData])

  const field = (key: keyof Initial) => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value }) })

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
      <form action={action} className="space-y-4">
        <input type="hidden" name="slug" value={form.slug} />
        {mode === 'create' && <div className="space-y-1"><Label htmlFor="slug">Slug</Label><Input id="slug" name="slug" placeholder="order-confirmation" {...field('slug')} required /></div>}
        <div className="space-y-1"><Label htmlFor="name">Name</Label><Input id="name" name="name" {...field('name')} required /></div>
        <div className="space-y-1"><Label htmlFor="subject">Subject</Label><Input id="subject" name="subject" {...field('subject')} required /></div>
        <div className="space-y-1"><Label htmlFor="html">HTML</Label><Textarea id="html" name="html" rows={18} className="font-mono text-xs" {...field('html')} required /></div>
        <div className="space-y-1"><Label htmlFor="text">Plain text (optional, generated from HTML when empty)</Label><Textarea id="text" name="text" rows={5} className="font-mono text-xs" {...field('text')} /></div>
        <div className="space-y-1"><Label htmlFor="sampleData">Sample data (JSON, used for preview and test sends)</Label><Textarea id="sampleData" name="sampleData" rows={5} className="font-mono text-xs" {...field('sampleData')} /></div>
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.ok && <p className="text-sm text-emerald-700">Saved as a new version.</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>{mode === 'create' ? 'Create template' : 'Save new version'}</Button>
          <Link href="/templates" className="text-sm self-center underline">Back</Link>
        </div>
      </form>

      <div className="space-y-4">
        <Tabs defaultValue="html">
          <TabsList><TabsTrigger value="html">Preview</TabsTrigger><TabsTrigger value="text">Text</TabsTrigger></TabsList>
          <TabsContent value="html">
            {preview && 'error' in preview ? (
              <p className="text-sm text-destructive">{preview.error}</p>
            ) : (
              <>
                <p className="text-sm mb-2"><span className="text-muted-foreground">Subject:</span> {preview?.subject}</p>
                <iframe title="preview" sandbox="" srcDoc={preview?.html ?? ''} className="w-full h-[520px] rounded border bg-white" />
              </>
            )}
          </TabsContent>
          <TabsContent value="text"><pre className="text-xs whitespace-pre-wrap rounded border p-3 h-[560px] overflow-auto">{preview && 'text' in preview ? preview.text : ''}</pre></TabsContent>
        </Tabs>
        {preview && 'warnings' in preview && preview.warnings.length > 0 && (
          <ul className="text-xs text-amber-700 list-disc pl-4">{preview.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        )}

        {mode === 'edit' && (
          <div className="space-y-4 border-t pt-4">
            <form action={testAction} className="flex gap-2 items-end">
              <input type="hidden" name="slug" value={form.slug} />
              <div className="space-y-1 flex-1"><Label htmlFor="to">Send a test with the sample data</Label><Input id="to" name="to" type="email" placeholder="you@example.com" required /></div>
              <Button type="submit" variant="outline" disabled={testPending}>Send test</Button>
            </form>
            {testState.error && <p className="text-sm text-destructive">{testState.error}</p>}
            {testState.ok && <p className="text-sm text-emerald-700">Queued. Check Messages for delivery status.</p>}
            <div>
              <h3 className="text-sm font-medium mb-1">Versions</h3>
              <ul className="text-xs text-muted-foreground space-y-0.5">{versions.map((v) => <li key={v.version}>v{v.version} · {v.subject} · {new Date(v.createdAt).toLocaleString()}</li>)}</ul>
            </div>
            <form action={deleteTemplateAction}><input type="hidden" name="slug" value={form.slug} /><Button type="submit" variant="ghost" size="sm" className="text-destructive">Delete template</Button></form>
          </div>
        )}
      </div>
    </div>
  )
}
