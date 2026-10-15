'use client'

import { AlignLeft, ArrowDown, ArrowUp, ListChecks, type LucideIcon, Star, Trash2 } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { blankQuestion, QUESTION_LABELS, type SurveyQuestion, type SurveyQuestionType } from '@/lib/surveys/schemas'

const QUESTION_ICONS: Record<SurveyQuestionType, LucideIcon> = {
  text: AlignLeft,
  choice: ListChecks,
  rating: Star,
}

const PALETTE: SurveyQuestionType[] = ['text', 'choice', 'rating']

export function QuestionEditor({ value, onChange }: { value: SurveyQuestion[]; onChange: (questions: SurveyQuestion[]) => void }) {
  const add = (type: SurveyQuestionType) => onChange([...value, blankQuestion(type)])
  const update = (id: string, patch: Partial<SurveyQuestion>) => onChange(value.map((q) => (q.id === id ? ({ ...q, ...patch } as SurveyQuestion) : q)))
  const remove = (id: string) => onChange(value.filter((q) => q.id !== id))
  const move = (index: number, delta: number) => {
    const to = index + delta
    if (to < 0 || to >= value.length) return
    const next = [...value]
    const [item] = next.splice(index, 1)
    next.splice(to, 0, item)
    onChange(next)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {PALETTE.map((type) => {
          const Icon = QUESTION_ICONS[type]
          return (
            <Button key={type} type="button" variant="outline" size="sm" onClick={() => add(type)}>
              <Icon /> {QUESTION_LABELS[type]}
            </Button>
          )
        })}
      </div>

      {value.length === 0 ? (
        <EmptyState title="No questions yet. Add one above to start building your survey." />
      ) : (
        <div className="space-y-3">
          {value.map((q, i) => {
            const Icon = QUESTION_ICONS[q.type]
            return (
              <Card key={q.id}>
                <CardHeader className="flex-row items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2"><Icon className="size-4" /> {QUESTION_LABELS[q.type]}</CardTitle>
                  <div className="flex gap-1">
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="Move up" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp /></Button>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="Move down" onClick={() => move(i, 1)} disabled={i === value.length - 1}><ArrowDown /></Button>
                    <Button type="button" size="icon-sm" variant="ghost" className="text-destructive" aria-label="Remove question" onClick={() => remove(q.id)}><Trash2 /></Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="space-y-1"><Label htmlFor={`${q.id}-label`}>Question</Label><Input id={`${q.id}-label`} value={q.label} onChange={(e) => update(q.id, { label: e.target.value })} /></div>
                  {q.type === 'choice' && (
                    <div className="space-y-1">
                      <Label htmlFor={`${q.id}-options`}>Options (comma separated)</Label>
                      <Input
                        id={`${q.id}-options`}
                        value={q.options.join(', ')}
                        onChange={(e) => update(q.id, { options: e.target.value.split(',').map((o) => o.trim()).filter(Boolean) } as Partial<SurveyQuestion>)}
                      />
                    </div>
                  )}
                  <div className="flex items-center gap-1.5">
                    <Checkbox id={`${q.id}-required`} checked={q.required} onCheckedChange={(c) => update(q.id, { required: c === true })} />
                    <Label htmlFor={`${q.id}-required`} className="font-normal">Required</Label>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
