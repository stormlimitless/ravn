'use client'

import { useActionState, useMemo, useState } from 'react'
import Link from 'next/link'
import { Blocks, Code2 } from 'lucide-react'
import { CodeEditor, mergeTagPaths } from '@/components/code-editor'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { LivePreview } from '@/components/live-preview'
import { cn } from '@/lib/utils'
import { createTemplateAction, deleteTemplateAction, restoreTemplateVersionAction, sendTestAction, updateTemplateAction, type FormState } from './actions'
import { TemplateThumbnail } from './template-thumbnail'

type Initial = { slug: string; name: string; subject: string; html: string; text: string; sampleData: string }
type Version = { version: number; subject: string; createdAt: string; builder: boolean }

function parseSample(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function ModeSwitch({ mode, onChange }: { mode: 'builder' | 'code'; onChange: (mode: 'builder' | 'code') => void }) {
  const item = (value: 'builder' | 'code', label: string, Icon: typeof Blocks) => (
    <button type="button" role="radio" aria-checked={mode === value} onClick={() => onChange(value)} className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors', mode === value ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
      <Icon className="size-4" /> {label}
    </button>
  )
  return (
    <div role="radiogroup" aria-label="How to edit the content" className="inline-flex rounded-lg bg-muted p-1">
      {item('builder', 'Builder', Blocks)}
      {item('code', 'HTML code', Code2)}
    </div>
  )
}

export function TemplateEditor({ mode, initial, versions = [], builder = false }: { mode: 'create' | 'edit'; initial: Initial; versions?: Version[]; builder?: boolean }) {
  const [form, setForm] = useState(initial)
  const [content, setContent] = useState<'builder' | 'code'>(mode === 'edit' && builder ? 'builder' : 'code')
  const [state, action, pending] = useActionState<FormState, FormData>(mode === 'create' ? createTemplateAction : updateTemplateAction, {})
  const [testState, testAction, testPending] = useActionState<FormState, FormData>(sendTestAction, {})
  const sample = useMemo(() => parseSample(form.sampleData), [form.sampleData])
  const tags = useMemo(() => [...mergeTagPaths(sample ?? {}), 'unsubscribeUrl'], [sample])
  const htmlChanged = form.html !== initial.html

  const field = (key: keyof Initial) => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value }) })

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
      <form action={action} className="min-w-0 space-y-6">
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
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Content</CardTitle>
            {mode === 'edit' && <ModeSwitch mode={content} onChange={setContent} />}
          </CardHeader>
          <CardContent className="space-y-4">
            {content === 'builder' ? (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="shrink-0 overflow-hidden rounded-md border">
                  <TemplateThumbnail html={form.html} width={200} height={150} scale={0.33} />
                </div>
                <div className="space-y-2">
                  <p className="text-sm">
                    {builder
                      ? 'Drag and drop blocks, sections and layouts. Every save in the builder becomes a new version here.'
                      : 'This template is written as HTML. The builder reads it back into blocks where it can, and keeps the rest as Code blocks.'}
                  </p>
                  {htmlChanged ? (
                    <p className="text-sm text-amber-700">Save your HTML changes first: the builder opens the saved version.</p>
                  ) : (
                    <Button nativeButton={false} render={<Link href={`/templates/${form.slug}/design`} />}><Blocks /> Open in the builder</Button>
                  )}
                </div>
                <input type="hidden" name="html" value={form.html} />
              </div>
            ) : (
              <div className="space-y-2">
                {builder && <Alert><AlertDescription>Saving HTML edits here detaches the template from its builder blocks. The builder can read the HTML back, but custom markup becomes Code blocks.</AlertDescription></Alert>}
                <Label htmlFor="html-editor">HTML</Label>
                <CodeEditor id="html-editor" label="HTML" name="html" value={form.html} onChange={(html) => setForm((f) => ({ ...f, html }))} tags={tags} />
                <p className="text-xs text-muted-foreground">Type <code className="rounded bg-muted px-1">{'{{'}</code> for merge tags from the sample data.</p>
              </div>
            )}
            <div className="space-y-1"><Label htmlFor="text">Plain text (optional, generated from HTML when empty)</Label><Textarea id="text" name="text" rows={5} className="font-mono text-xs" {...field('text')} /></div>
            <div className="space-y-1"><Label htmlFor="sampleData">Sample data (JSON, used for preview and test sends)</Label><Textarea id="sampleData" name="sampleData" rows={5} className="font-mono text-xs" {...field('sampleData')} /></div>
          </CardContent>
        </Card>

        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.ok && <p className="text-sm text-emerald-700">Saved as a new version.</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>{mode === 'create' ? 'Create template' : 'Save new version'}</Button>
          <Link href="/templates" className="self-center text-sm underline">Back</Link>
        </div>
      </form>

      <div className="min-w-0 space-y-4">
        {sample ? <LivePreview subject={form.subject} html={form.html} text={form.text || null} data={sample} /> : <p className="text-sm text-destructive">Sample data is not valid JSON.</p>}

        {mode === 'edit' && (
          <div className="space-y-4 border-t pt-4">
            <form action={testAction} className="flex items-end gap-2">
              <input type="hidden" name="slug" value={form.slug} />
              <div className="flex-1 space-y-1"><Label htmlFor="to">Send a test with the sample data</Label><Input id="to" name="to" type="email" placeholder="you@example.com" required /></div>
              <Button type="submit" variant="outline" disabled={testPending}>Send test</Button>
            </form>
            {testState.error && <p className="text-sm text-destructive">{testState.error}</p>}
            {testState.ok && <p className="text-sm text-emerald-700">Queued. Check Messages for delivery status.</p>}
            <div>
              <h3 className="mb-2 text-sm font-medium">Versions</h3>
              <Table>
                <TableHeader><TableRow><TableHead>Version</TableHead><TableHead>Subject</TableHead><TableHead>Created</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {versions.map((v, i) => (
                    <TableRow key={v.version}>
                      <TableCell className="tabular-nums">
                        v{v.version} {v.builder && <Badge variant="secondary" className="ml-1">Builder</Badge>}
                      </TableCell>
                      <TableCell>{v.subject}</TableCell>
                      <TableCell className="text-xs">{new Date(v.createdAt).toLocaleString()}</TableCell>
                      <TableCell className="text-right">
                        {i === 0 ? (
                          <span className="text-xs text-muted-foreground">Current</span>
                        ) : (
                          <form action={restoreTemplateVersionAction}>
                            <input type="hidden" name="slug" value={form.slug} />
                            <input type="hidden" name="version" value={v.version} />
                            <Button type="submit" size="xs" variant="ghost" aria-label={`Restore v${v.version}`}>Restore</Button>
                          </form>
                        )}
                      </TableCell>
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
