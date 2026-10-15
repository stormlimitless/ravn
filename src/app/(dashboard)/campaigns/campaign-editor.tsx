'use client'

import { useActionState, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { LivePreview } from '@/components/live-preview'
import { previewContext } from '@/lib/campaigns/sample'
import { blocksToHtml, parseBlocksFromHtml, type Block } from '@/lib/campaigns/blocks'
import { BlockBuilder } from './block-builder'
import { audienceCountAction, saveCampaignAction, sendCampaignTestAction, type FormState } from './actions'

export type EditorValues = { id: string; name: string; subject: string; from: string; fromName: string; replyTo: string; listId: string; segmentId: string; tagFilter: string; templateId: string; html: string; text: string }
export type EditorTemplate = { id: string; name: string; html: string; text: string | null }
type Props = { mode: 'create' | 'edit'; initial: EditorValues; lists: Array<{ id: string; name: string }>; segments: Array<{ id: string; name: string }>; templates: EditorTemplate[]; identities: string[] }

export function CampaignEditor({ mode, initial, lists, segments, templates, identities }: Props) {
  const [form, setForm] = useState(initial)
  const [contentMode, setContentMode] = useState<'html' | 'template'>(initial.templateId ? 'template' : 'html')
  const initialBlocks = useMemo(() => parseBlocksFromHtml(initial.html), [initial.html])
  const [htmlSubMode, setHtmlSubMode] = useState<'blocks' | 'html'>(initialBlocks ? 'blocks' : initial.html ? 'html' : 'blocks')
  const [blocks, setBlocks] = useState<Block[]>(initialBlocks ?? [])
  const blocksHtml = useMemo(() => blocksToHtml(blocks), [blocks])
  const [scheduledAt, setScheduledAt] = useState('')
  const [count, setCount] = useState<number | null>(null)
  const [state, action, pending] = useActionState<FormState, FormData>(saveCampaignAction, {})
  const [testState, testAction, testPending] = useActionState<FormState, FormData>(sendCampaignTestAction, {})

  useEffect(() => {
    if (!form.listId) return
    let stale = false
    const handle = setTimeout(async () => {
      const n = await audienceCountAction(form.listId, form.tagFilter, form.segmentId)
      if (!stale) setCount(n)
    }, 300)
    return () => {
      stale = true
      clearTimeout(handle)
    }
  }, [form.listId, form.tagFilter, form.segmentId])

  const template = templates.find((t) => t.id === form.templateId)
  const previewHtml = contentMode === 'template' ? template?.html ?? '' : htmlSubMode === 'blocks' ? blocksHtml : form.html
  const previewText = contentMode === 'template' ? template?.text ?? null : htmlSubMode === 'blocks' ? null : form.text || null
  const data = useMemo(() => previewContext({ name: form.name, subject: form.subject }), [form.name, form.subject])
  const field = (key: keyof EditorValues) => ({ value: form[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value }) })
  const selectField = (key: keyof EditorValues) => ({ value: form[key], onValueChange: (v: string | null) => setForm({ ...form, [key]: v ?? '' }) })

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
      <form action={action} className="space-y-6">
        <input type="hidden" name="id" value={form.id} />
        <input type="hidden" name="contentMode" value={contentMode} />
        <input type="hidden" name="scheduledAtIso" value={scheduledAt ? new Date(scheduledAt).toISOString() : ''} />

        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1"><Label htmlFor="name">Name</Label><Input id="name" name="name" placeholder="September newsletter" {...field('name')} required /></div>
            <div className="space-y-1"><Label htmlFor="subject">Subject</Label><Input id="subject" name="subject" placeholder="Hi {{contact.firstName}}, here is what's new" {...field('subject')} required /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label htmlFor="from">From address</Label><Input id="from" name="from" type="email" {...field('from')} required /></div>
              <div className="space-y-1"><Label htmlFor="fromName">From name</Label><Input id="fromName" name="fromName" {...field('fromName')} /></div>
            </div>
            <p className="text-xs text-muted-foreground">Verified: {identities.length > 0 ? identities.join(', ') : 'none yet'}</p>
            <div className="space-y-1"><Label htmlFor="replyTo">Reply-to (optional)</Label><Input id="replyTo" name="replyTo" type="email" {...field('replyTo')} /></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Audience</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="listId">List</Label>
                <Select name="listId" {...selectField('listId')} required>
                  <SelectTrigger id="listId" className="w-full"><SelectValue placeholder="Choose a list" /></SelectTrigger>
                  <SelectContent>
                    {lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="segmentId">Narrow by segment (optional)</Label>
                <Select name="segmentId" {...selectField('segmentId')}>
                  <SelectTrigger id="segmentId" className="w-full"><SelectValue placeholder="Everyone on the list" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Everyone on the list</SelectItem>
                    {segments.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label htmlFor="tagFilter">Only contacts with tag (optional)</Label><Input id="tagFilter" name="tagFilter" placeholder="vip" {...field('tagFilter')} /></div>
            </div>
            <p className="text-sm">{!form.listId || count === null ? 'Choose a list to see the audience size.' : `${count} eligible recipient${count === 1 ? '' : 's'}`}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Content</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-1"><input type="radio" name="contentModeChoice" checked={contentMode === 'html'} onChange={() => setContentMode('html')} /> Compose email</label>
              <label className="flex items-center gap-1"><input type="radio" name="contentModeChoice" checked={contentMode === 'template'} onChange={() => setContentMode('template')} /> Use a template</label>
            </div>
            {contentMode === 'template' ? (
              <Select name="templateId" {...selectField('templateId')}>
                <SelectTrigger aria-label="Template" className="w-full"><SelectValue placeholder="Choose a template" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Choose a template</SelectItem>
                  {templates.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : (
              <>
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
                  <>
                    <div className="space-y-1"><Label htmlFor="html">HTML</Label><Textarea id="html" name="html" rows={16} className="font-mono text-xs" {...field('html')} /></div>
                    <div className="space-y-1"><Label htmlFor="text">Plain text (optional)</Label><Textarea id="text" name="text" rows={4} className="font-mono text-xs" {...field('text')} /></div>
                  </>
                )}
              </>
            )}
            <p className="text-xs text-muted-foreground">Variables: contact.email, contact.firstName, contact.lastName, any contact attribute, unsubscribeUrl, campaign.name. An unsubscribe footer is added when unsubscribeUrl is not used.</p>
          </CardContent>
        </Card>

        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.ok && <p className="text-sm text-emerald-700">Draft saved.</p>}
        <div className="flex flex-wrap items-end gap-2">
          <Button type="submit" name="intent" value="save" variant="outline" disabled={pending}>Save draft</Button>
          <Button type="submit" name="intent" value="send" disabled={pending}>Send now</Button>
          <div className="flex items-end gap-2">
            <div className="space-y-1"><Label htmlFor="scheduledAt">Schedule for</Label><Input id="scheduledAt" type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="w-56" /></div>
            <Button type="submit" name="intent" value="schedule" variant="outline" disabled={pending || !scheduledAt}>Schedule</Button>
          </div>
          <Link href="/campaigns" className="text-sm self-center underline">Back</Link>
        </div>
      </form>

      <div className="space-y-4">
        <LivePreview subject={form.subject} html={previewHtml} text={previewText} data={data} />
        {mode === 'edit' && (
          <div className="space-y-2 border-t pt-4">
            <form action={testAction} className="flex gap-2 items-end">
              <input type="hidden" name="id" value={form.id} />
              <div className="space-y-1 flex-1"><Label htmlFor="to">Send a test to</Label><Input id="to" name="to" type="email" placeholder="you@example.com" required /></div>
              <Button type="submit" variant="outline" disabled={testPending}>Send test</Button>
            </form>
            {testState.error && <p className="text-sm text-destructive">{testState.error}</p>}
            {testState.ok && <p className="text-sm text-emerald-700">Queued with the saved draft content. Check Messages for delivery status.</p>}
          </div>
        )}
      </div>
    </div>
  )
}
