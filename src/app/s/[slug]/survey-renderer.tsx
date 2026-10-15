'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { SurveyQuestion } from '@/lib/surveys/schemas'
import { submitSurveyAction, type SubmitState } from './actions'

export function SurveyRenderer({
  slug,
  heading,
  description,
  collectEmail,
  questions,
  thankYouMessage,
}: {
  slug: string
  heading: string
  description: string | null
  collectEmail: boolean
  questions: SurveyQuestion[]
  thankYouMessage: string | null
}) {
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitSurveyAction, {})

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>{heading}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        {state.ok ? (
          <p className="text-sm text-emerald-700">{thankYouMessage || 'Thanks for your feedback!'}</p>
        ) : (
          <form action={action} className="space-y-4">
            <input type="hidden" name="slug" value={slug} />
            <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 opacity-0" />

            {collectEmail && <div className="space-y-1"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" required /></div>}

            {questions.map((q) => (
              <div key={q.id} className="space-y-1.5">
                <Label>{q.label}{q.required && <span className="text-destructive"> *</span>}</Label>
                {q.type === 'text' && <Input name={q.id} required={q.required} />}
                {q.type === 'choice' && (
                  <div className="space-y-1">
                    {q.options.map((opt) => (
                      <label key={opt} className="flex items-center gap-2 text-sm">
                        <input type="radio" name={q.id} value={opt} required={q.required} /> {opt}
                      </label>
                    ))}
                  </div>
                )}
                {q.type === 'rating' && (
                  <div className="flex gap-3">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <label key={n} className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
                        <input type="radio" name={q.id} value={String(n)} required={q.required} /> {n}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {state.error && <p className="text-sm text-destructive">{state.error}</p>}
            <Button type="submit" className="w-full" disabled={pending}>Submit</Button>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
