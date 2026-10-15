'use client'

import { useActionState, useMemo, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { LivePreview } from '@/components/live-preview'
import { blocksToHtml, parseBlocksFromHtml, type Block } from '@/lib/campaigns/blocks'
import { BlockBuilder } from '../campaigns/block-builder'
import { createTemplateAction, deleteTemplateAction, sendTestAction, updateTemplateAction, type FormState } from './actions'

type Initial = { slug: string; name: string; subject: string; html: string; text: string; sampleData: string }
type Version = { version: number; subject: string; createdAt: string }

function parseSample(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function TemplateEditor({ mode, initial, versions = [] }: { mode: 'create' | 'edit'; initial: Initial; versions?: Version[] }) {
  const [form, setForm] = useState(initial)
  const initialBlocks = useMemo(() => parseBlocksFromHtml(initial.html), [initial.html])
  const [htmlSubMode, setHtmlSubMode] = useState<'blocks' | 'html'>(initialBlocks ? 'blocks' : initial.html ? 'html' : 'blocks')
  const [blocks, setBlocks] = useState<Block[]>(initialBlocks ?? [])
  const blocksHtml = useMemo(() => blocksToHtml(blocks), [blocks])
  const [state, action, pending] = useActionState<FormState, FormData>(mode === 'create' ? createTemplateAction : updateTemplateAction, {})
  const [testState, testAction, testPending] = useActionState<FormState, FormData>(sendTestAction, {})
  const sample = useMemo(() => parseSample(form.sampleData), [form.sampleData])
  const previewHtml = htmlSubMode === 'blocks' ? blocksHtml : form.html

  const field = (key: keyof Initial) => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value }) })

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
      <form action={action} className="space-y-6">
        <input type="hidden" name="slug" value={form.slug} />

        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {mode === 'create' && <div className="space-y-1"><Label htmlFor="slug">Slug</Label><Input id="slug" name="slug" placeholder="order-confirmation" {...field('slug')} required /></div>}
            <div className="space-y-1"><Label htmlFor="name">Name</Label><Input id="name" name="name" {...field('name')} required /></div>
            <div className="space-y-1"><Label htmlFor="subject">Subject</Label><Input id="subject" name="subject" {...field('subject')} required /></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Content</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-1"><input type="radio" name="htmlSubMode" checked={htmlSubMode === 'blocks'} onChange={() => setHtmlSubMode('blocks')} /> Build</label>
              <label className="flex items-center gap-1"><input type="radio" name="htmlSubMode" checked={htmlSubMode === 'html'} onChange={() => setHtmlSubMode('html')} /> Code</label>
            </div>
            {htmlSubMode === 'blocks' ? (
              <>
                <BlockBuilder value={blocks} onChange={setBlocks} />
                <input type="hidden" name="html" value={blocksHtml} />
              </>
            ) : (
              <div className="space-y-1"><Label htmlFor="html">HTML</Label><Textarea id="html" name="html" rows={18} className="font-mono text-xs" {...field('html')} required /></div>
            )}
            <div className="space-y-1"><Label htmlFor="text">Plain text (optional, generated from HTML when empty)</Label><Textarea id="text" name="text" rows={5} className="font-mono text-xs" {...field('text')} /></div>
            <div className="space-y-1"><Label htmlFor="sampleData">Sample data (JSON, used for preview and test sends)</Label><Textarea id="sampleData" name="sampleData" rows={5} className="font-mono text-xs" {...field('sampleData')} /></div>
          </CardContent>
        </Card>

        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.ok && <p className="text-sm text-emerald-700">Saved as a new version.</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>{mode === 'create' ? 'Create template' : 'Save new version'}</Button>
          <Link href="/templates" className="text-sm self-center underline">Back</Link>
        </div>
      </form>

      <div className="space-y-4">
        {sample ? <LivePreview subject={form.subject} html={previewHtml} text={form.text || null} data={sample} /> : <p className="text-sm text-destructive">Sample data is not valid JSON.</p>}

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
              <h3 className="text-sm font-medium mb-2">Versions</h3>
              <Table>
                <TableHeader><TableRow><TableHead>Version</TableHead><TableHead>Subject</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
                <TableBody>
                  {versions.map((v) => (
                    <TableRow key={v.version}>
                      <TableCell className="tabular-nums">v{v.version}</TableCell>
                      <TableCell>{v.subject}</TableCell>
                      <TableCell className="text-xs">{new Date(v.createdAt).toLocaleString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <form action={deleteTemplateAction}><input type="hidden" name="slug" value={form.slug} /><Button type="submit" variant="ghost" size="sm" className="text-destructive">Delete template</Button></form>
          </div>
        )}
      </div>
    </div>
  )
}
