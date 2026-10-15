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
import type { SurveyQuestion } from '@/lib/surveys/schemas'
import { QuestionEditor } from './question-editor'
import { saveSurveyAction, type FormState } from './actions'

export type EditorValues = {
  id: string
  slug: string
  name: string
  status: 'draft' | 'published'
  heading: string
  description: string
  collectEmail: boolean
  thankYouMessage: string
}

export function SurveyEditor({ mode, initial, initialQuestions }: { mode: 'create' | 'edit'; initial: EditorValues; initialQuestions: SurveyQuestion[] }) {
  const [form, setForm] = useState(initial)
  const [questions, setQuestions] = useState<SurveyQuestion[]>(initialQuestions)
  const [state, action, pending] = useActionState<FormState, FormData>(saveSurveyAction, {})
  const field = (key: keyof EditorValues) => ({ value: form[key] as string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value }) })

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="id" value={form.id} />
      <input type="hidden" name="questions" value={JSON.stringify(questions)} />

      <Card>
        <CardHeader><CardTitle>Details</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label htmlFor="name">Name</Label><Input id="name" name="name" placeholder="Customer feedback" {...field('name')} required /></div>
            <div className="space-y-1"><Label htmlFor="slug">Slug</Label><Input id="slug" name="slug" placeholder="feedback" {...field('slug')} required /></div>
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
        <CardHeader><CardTitle>Introduction</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1"><Label htmlFor="heading">Heading</Label><Input id="heading" name="heading" placeholder="Tell us what you think" {...field('heading')} required /></div>
          <div className="space-y-1"><Label htmlFor="description">Description (optional)</Label><Textarea id="description" name="description" rows={3} {...field('description')} /></div>
          <div className="flex items-center gap-1.5">
            <Checkbox id="collectEmail" name="collectEmail" checked={form.collectEmail} onCheckedChange={(c) => setForm({ ...form, collectEmail: c === true })} />
            <Label htmlFor="collectEmail" className="font-normal">Ask for the respondent&apos;s email (links the response to a contact)</Label>
          </div>
          <div className="space-y-1"><Label htmlFor="thankYouMessage">Thank-you message (optional)</Label><Input id="thankYouMessage" name="thankYouMessage" placeholder="Thanks for your feedback!" {...field('thankYouMessage')} /></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Questions</CardTitle></CardHeader>
        <CardContent>
          <QuestionEditor value={questions} onChange={setQuestions} />
        </CardContent>
      </Card>

      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      {state.ok && <p className="text-sm text-emerald-700">Saved.</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{mode === 'create' ? 'Create survey' : 'Save survey'}</Button>
        <Link href="/surveys" className="text-sm self-center underline">Back</Link>
      </div>
    </form>
  )
}
