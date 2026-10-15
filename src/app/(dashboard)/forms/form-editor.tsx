'use client'

import { useActionState, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { saveFormAction, type FormState } from './actions'

export type EditorValues = {
  id: string
  slug: string
  name: string
  status: 'draft' | 'published'
  heading: string
  description: string
  collectFirstName: boolean
  collectLastName: boolean
  tags: string
  listId: string
  redirectUrl: string
  submitLabel: string
}

export function FormEditor({ mode, initial, lists }: { mode: 'create' | 'edit'; initial: EditorValues; lists: Array<{ id: string; name: string }> }) {
  const [form, setForm] = useState(initial)
  const [state, action, pending] = useActionState<FormState, FormData>(saveFormAction, {})
  const field = (key: keyof EditorValues) => ({ value: form[key] as string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value }) })

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="id" value={form.id} />

      <Card>
        <CardHeader><CardTitle>Details</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label htmlFor="name">Name</Label><Input id="name" name="name" placeholder="Newsletter signup" {...field('name')} required /></div>
            <div className="space-y-1"><Label htmlFor="slug">Slug</Label><Input id="slug" name="slug" placeholder="newsletter" {...field('slug')} required /></div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="status">Status</Label>
            <Select name="status" value={form.status} onValueChange={(v) => setForm({ ...form, status: v as EditorValues['status'] })}>
              <SelectTrigger id="status" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="published">Published</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Form content</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1"><Label htmlFor="heading">Heading</Label><Input id="heading" name="heading" placeholder="Join our newsletter" {...field('heading')} required /></div>
          <div className="space-y-1"><Label htmlFor="description">Description (optional)</Label><Textarea id="description" name="description" rows={3} {...field('description')} /></div>
          <div className="space-y-1"><Label htmlFor="submitLabel">Submit button text</Label><Input id="submitLabel" name="submitLabel" {...field('submitLabel')} required /></div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5"><Checkbox id="collectFirstName" name="collectFirstName" checked={form.collectFirstName} onCheckedChange={(c) => setForm({ ...form, collectFirstName: c === true })} /><Label htmlFor="collectFirstName" className="font-normal">Collect first name</Label></div>
            <div className="flex items-center gap-1.5"><Checkbox id="collectLastName" name="collectLastName" checked={form.collectLastName} onCheckedChange={(c) => setForm({ ...form, collectLastName: c === true })} /><Label htmlFor="collectLastName" className="font-normal">Collect last name</Label></div>
          </div>
          <div className="space-y-1"><Label htmlFor="tags">Tags to apply (comma separated, optional)</Label><Input id="tags" name="tags" placeholder="newsletter, website" {...field('tags')} /></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Audience &amp; behavior</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="listId">Add subscribers to list (optional)</Label>
            <Select name="listId" value={form.listId} onValueChange={(v) => setForm({ ...form, listId: v ?? '' })}>
              <SelectTrigger id="listId" className="w-full"><SelectValue placeholder="No list" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="">No list</SelectItem>
                {lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1"><Label htmlFor="redirectUrl">Redirect URL after submit (optional)</Label><Input id="redirectUrl" name="redirectUrl" type="url" placeholder="https://example.com/thanks" {...field('redirectUrl')} /></div>
        </CardContent>
      </Card>

      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      {state.ok && <p className="text-sm text-emerald-700">Saved.</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{mode === 'create' ? 'Create form' : 'Save form'}</Button>
        <Link href="/forms" className="text-sm self-center underline">Back</Link>
      </div>
    </form>
  )
}
