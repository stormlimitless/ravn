'use client'

import { useActionState, useMemo, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { LivePreview } from '@/components/live-preview'
import { previewRunContext } from '@/lib/campaigns/sample'
import type { SendStep, Step } from '@/lib/automations/schemas'
import { remapDelete, remapInsert, remapMove } from '@/lib/automations/remap'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { blankCondition, FilterBuilder } from '../segments/filter-builder'
import { saveAutomationAction, type FormState } from './actions'

export type EditorTriggerType = 'event' | 'list_subscribed' | 'segment_entered' | 'segment_exited'
export type EditorValues = { id: string; name: string; triggerType: EditorTriggerType; triggerEvent: string; triggerListId: string; triggerSegmentId: string; reentry: 'once' | 'always'; steps: Step[] }
export type EditorTemplate = { id: string; name: string; html: string; text: string | null }
type Props = {
  mode: 'create' | 'edit'
  initial: EditorValues
  lists: Array<{ id: string; name: string }>
  segments: Array<{ id: string; name: string }>
  templates: EditorTemplate[]
  identities: string[]
  defaultFrom: string
  starterHtml: string
}
type Unit = 'minutes' | 'hours' | 'days'
const UNIT_SECONDS: Record<Unit, number> = { minutes: 60, hours: 3600, days: 86_400 }
const STEP_LABELS: Record<Step['type'], string> = { wait: 'Wait', send: 'Send email', branch: 'Branch', exit: 'Exit' }

function splitSeconds(seconds: number): { amount: number; unit: Unit } {
  if (seconds % 86_400 === 0) return { amount: seconds / 86_400, unit: 'days' }
  if (seconds % 3600 === 0) return { amount: seconds / 3600, unit: 'hours' }
  return { amount: Math.max(1, Math.round(seconds / 60)), unit: 'minutes' }
}

export function AutomationEditor({ mode, initial, lists, segments, templates, identities, defaultFrom, starterHtml }: Props) {
  const [form, setForm] = useState(initial)
  const [previewIndex, setPreviewIndex] = useState<number>(() => initial.steps.findIndex((s) => s.type === 'send'))
  const [stepError, setStepError] = useState<string | null>(null)
  const [state, action, pending] = useActionState<FormState, FormData>(saveAutomationAction, {})
  const select = 'h-9 rounded-md border bg-background px-2 text-sm'

  const setStep = (index: number, step: Step) => setForm({ ...form, steps: form.steps.map((s, i) => (i === index ? step : s)) })

  // Branch targets are absolute indices, so every structural change goes through the remap module,
  // which refuses a change that would orphan a target rather than silently repointing it.
  const applyRemap = (result: { steps: Step[]; ok: boolean }, message: string) => {
    if (!result.ok) {
      setStepError(message)
      return
    }
    setStepError(null)
    setForm({ ...form, steps: result.steps })
  }

  const removeStep = (index: number) =>
    applyRemap(remapDelete(form.steps, index), 'A branch points at that step. Repoint the branch before deleting it.')

  const moveStep = (index: number, delta: number) =>
    applyRemap(remapMove(form.steps, index, index + delta), 'That move would leave a branch pointing backwards.')

  const appendStep = (step: Step) => applyRemap(remapInsert(form.steps, form.steps.length, step), 'That step could not be added.')

  const addSend = () => {
    const newIndex = form.steps.length
    appendStep({ type: 'send', subject: '', from: defaultFrom, fromName: null, replyTo: null, templateId: null, html: starterHtml, text: null })
    if (form.steps[previewIndex]?.type !== 'send') setPreviewIndex(newIndex)
  }
  const addWait = () => appendStep({ type: 'wait', seconds: 60 })
  // Targets are given in pre-insert coordinates, which remapInsert shifts along with every other target,
  // so steps.length here lands on the end of the automation: carry straight on down either arm.
  const addBranch = () => appendStep({ type: 'branch', filter: { all: [blankCondition('tag', lists[0]?.id ?? 'placeholder')] }, then: form.steps.length, otherwise: form.steps.length })
  const addExit = () => appendStep({ type: 'exit' })

  const previewStep = form.steps[previewIndex]?.type === 'send' ? (form.steps[previewIndex] as SendStep) : undefined
  const previewTemplate = templates.find((t) => t.id === previewStep?.templateId)
  const previewData = useMemo(() => previewRunContext({ name: form.name }, form.triggerType === 'event' ? form.triggerEvent || 'example.event' : null), [form.name, form.triggerType, form.triggerEvent])

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
      <form action={action} className="space-y-4">
        <input type="hidden" name="id" value={form.id} />
        <input type="hidden" name="steps" value={JSON.stringify(form.steps)} />
        <div className="space-y-1"><Label htmlFor="name">Name</Label><Input id="name" name="name" placeholder="Welcome series" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="triggerType">Trigger</Label>
            <select id="triggerType" name="triggerType" className={`${select} w-full`} value={form.triggerType} onChange={(e) => setForm({ ...form, triggerType: e.target.value as EditorTriggerType })}>
              <option value="event">An event is recorded</option>
              <option value="list_subscribed">A contact subscribes to a list</option>
              <option value="segment_entered">A contact enters a segment</option>
              <option value="segment_exited">A contact leaves a segment</option>
            </select>
          </div>
          {form.triggerType === 'event' ? (
            <div className="space-y-1"><Label htmlFor="triggerEvent">Event name</Label><Input id="triggerEvent" name="triggerEvent" placeholder="order.created" value={form.triggerEvent} onChange={(e) => setForm({ ...form, triggerEvent: e.target.value })} /></div>
          ) : form.triggerType === 'list_subscribed' ? (
            <div className="space-y-1">
              <Label htmlFor="triggerListId">List</Label>
              <select id="triggerListId" name="triggerListId" className={`${select} w-full`} value={form.triggerListId} onChange={(e) => setForm({ ...form, triggerListId: e.target.value })}>
                <option value="">Choose a list</option>
                {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="triggerSegmentId">Segment</Label>
              <select id="triggerSegmentId" name="triggerSegmentId" className={`${select} w-full`} value={form.triggerSegmentId} onChange={(e) => setForm({ ...form, triggerSegmentId: e.target.value })}>
                <option value="">Choose a segment</option>
                {segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}
        </div>
        {(form.triggerType === 'segment_entered' || form.triggerType === 'segment_exited') && (
          <p className="text-xs text-muted-foreground">
            Activating turns on membership tracking for this segment. Membership is swept every few minutes, so a run starts within a few
            minutes of the change rather than instantly, and contacts already in the segment when tracking starts do not count as entering it.
          </p>
        )}
        <div className="space-y-1">
          <Label htmlFor="reentry">Re-entry</Label>
          <select id="reentry" name="reentry" className={`${select} w-full`} value={form.reentry} onChange={(e) => setForm({ ...form, reentry: e.target.value as EditorValues['reentry'] })}>
            <option value="once">Once per contact</option>
            <option value="always">Every time the trigger fires, after the previous run finished</option>
          </select>
        </div>
        <p className="text-xs text-muted-foreground">Verified senders: {identities.length > 0 ? identities.join(', ') : 'none yet'}</p>

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Steps</legend>
          {form.steps.length === 0 && <p className="text-sm text-muted-foreground">No steps yet. Add at least one send step before activating.</p>}
          {stepError && <Alert variant="destructive"><AlertDescription>{stepError}</AlertDescription></Alert>}
          {form.steps.map((step, i) => {
            const n = i + 1
            return (
              <div key={i} className="rounded border p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Step {n}: {STEP_LABELS[step.type]}</span>
                  <div className="flex gap-1">
                    <Button type="button" size="sm" variant="ghost" aria-label={`Move step ${n} up`} onClick={() => moveStep(i, -1)} disabled={i === 0}>↑</Button>
                    <Button type="button" size="sm" variant="ghost" aria-label={`Move step ${n} down`} onClick={() => moveStep(i, 1)} disabled={i === form.steps.length - 1}>↓</Button>
                    <Button type="button" size="sm" variant="ghost" aria-label={`Remove step ${n}`} className="text-destructive" onClick={() => removeStep(i)}>Remove</Button>
                  </div>
                </div>
                {step.type === 'wait' ? (
                  <div className="flex gap-2 items-end">
                    <div className="space-y-1"><Label htmlFor={`wait-amount-${i}`}>Wait for</Label><Input id={`wait-amount-${i}`} type="number" min={1} aria-label={`Step ${n} wait amount`} className="w-24" value={splitSeconds(step.seconds).amount} onChange={(e) => setStep(i, { type: 'wait', seconds: Math.max(1, Number(e.target.value) || 1) * UNIT_SECONDS[splitSeconds(step.seconds).unit] })} /></div>
                    <select aria-label={`Step ${n} wait unit`} className={select} value={splitSeconds(step.seconds).unit} onChange={(e) => setStep(i, { type: 'wait', seconds: splitSeconds(step.seconds).amount * UNIT_SECONDS[e.target.value as Unit] })}>
                      <option value="minutes">minutes</option><option value="hours">hours</option><option value="days">days</option>
                    </select>
                  </div>
                ) : step.type === 'send' ? (
                  <SendStepFields n={n} step={step} templates={templates} onChange={(s) => setStep(i, s)} onPreview={() => setPreviewIndex(i)} />
                ) : step.type === 'exit' ? (
                  <p className="text-sm text-muted-foreground">End the run here.</p>
                ) : (
                  <div className="space-y-3">
                    <FilterBuilder value={step.filter} onChange={(filter) => setStep(i, { ...step, filter })} lists={lists} />
                    <div className="flex items-center gap-3">
                      <Label htmlFor={`then-${i}`}>If it matches, go to</Label>
                      <select id={`then-${i}`} className={select} value={step.then} onChange={(e) => setStep(i, { ...step, then: Number(e.target.value) })}>
                        {form.steps.map((_, j) => j).filter((j) => j > i).map((j) => <option key={j} value={j}>Step {j + 1}</option>)}
                        <option value={form.steps.length}>End of automation</option>
                      </select>
                      <Label htmlFor={`else-${i}`}>Otherwise</Label>
                      <select id={`else-${i}`} className={select} value={step.otherwise} onChange={(e) => setStep(i, { ...step, otherwise: Number(e.target.value) })}>
                        {form.steps.map((_, j) => j).filter((j) => j > i).map((j) => <option key={j} value={j}>Step {j + 1}</option>)}
                        <option value={form.steps.length}>End of automation</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={addSend}>Add send step</Button>
            <Button type="button" variant="outline" size="sm" onClick={addWait}>Add wait step</Button>
            <Button type="button" variant="outline" size="sm" onClick={addBranch}>Add branch step</Button>
            <Button type="button" variant="outline" size="sm" onClick={addExit}>Add exit step</Button>
          </div>
          <p className="text-xs text-muted-foreground">Variables: contact.email, contact.firstName, contact.lastName, contact attributes, event.name, event.properties.*, automation.name, unsubscribeUrl (list triggers only).</p>
        </fieldset>

        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.ok && <p className="text-sm text-emerald-700">Saved.</p>}
        <div className="flex gap-2">
          <Button type="submit" name="intent" value="save" variant="outline" disabled={pending}>Save draft</Button>
          <Button type="submit" name="intent" value="activate" disabled={pending}>Activate</Button>
          <Link href="/automations" className="text-sm self-center underline">Back</Link>
        </div>
      </form>

      <div className="space-y-4">
        <div className="space-y-1">
          <Label htmlFor="previewIndex">Preview step</Label>
          <select id="previewIndex" className={`${select} w-full`} value={previewIndex} onChange={(e) => setPreviewIndex(Number(e.target.value))}>
            {form.steps.map((s, i) => (s.type === 'send' ? <option key={i} value={i}>Step {i + 1}: {s.subject || '(no subject)'}</option> : null))}
          </select>
        </div>
        {previewStep ? (
          <LivePreview subject={previewStep.subject} html={previewStep.templateId ? previewTemplate?.html ?? '' : previewStep.html ?? ''} text={previewStep.templateId ? previewTemplate?.text ?? null : previewStep.text ?? null} data={previewData} />
        ) : (
          <p className="text-sm text-muted-foreground">Add a send step to see a preview.</p>
        )}
        {mode === 'edit' && <p className="text-xs text-muted-foreground">Edits apply to runs that start after you save. Runs already in progress keep the steps they started with.</p>}
      </div>
    </div>
  )
}

function SendStepFields({ n, step, templates, onChange, onPreview }: { n: number; step: SendStep; templates: EditorTemplate[]; onChange: (s: SendStep) => void; onPreview: () => void }) {
  const mode = step.templateId ? 'template' : 'html'
  const select = 'h-9 rounded-md border bg-background px-2 text-sm w-full'
  return (
    <div className="space-y-2" onFocus={onPreview}>
      <div className="space-y-1"><Label htmlFor={`subject-${n}`}>Subject</Label><Input id={`subject-${n}`} aria-label={`Step ${n} subject`} value={step.subject} onChange={(e) => onChange({ ...step, subject: e.target.value })} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1"><Label htmlFor={`from-${n}`}>From address</Label><Input id={`from-${n}`} type="email" aria-label={`Step ${n} from`} value={step.from} onChange={(e) => onChange({ ...step, from: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor={`fromName-${n}`}>From name</Label><Input id={`fromName-${n}`} aria-label={`Step ${n} from name`} value={step.fromName ?? ''} onChange={(e) => onChange({ ...step, fromName: e.target.value || null })} /></div>
      </div>
      <div className="space-y-1"><Label htmlFor={`replyTo-${n}`}>Reply-to (optional)</Label><Input id={`replyTo-${n}`} type="email" aria-label={`Step ${n} reply-to`} value={step.replyTo ?? ''} onChange={(e) => onChange({ ...step, replyTo: e.target.value || null })} /></div>
      <div className="space-y-1">
        <Label htmlFor={`content-${n}`}>Content</Label>
        <select id={`content-${n}`} aria-label={`Step ${n} content`} className={select} value={mode} onChange={(e) => onChange(e.target.value === 'template' ? { ...step, templateId: templates[0]?.id ?? '', html: null, text: null } : { ...step, templateId: null, html: step.html ?? '<p>Hello {{contact.firstName}}</p>' })}>
          <option value="html">Write HTML</option>
          <option value="template">Use a template</option>
        </select>
      </div>
      {mode === 'template' ? (
        <select aria-label={`Step ${n} template`} className={select} value={step.templateId ?? ''} onChange={(e) => onChange({ ...step, templateId: e.target.value })}>
          <option value="">Choose a template</option>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      ) : (
        <>
          <div className="space-y-1"><Label htmlFor={`html-${n}`}>HTML</Label><Textarea id={`html-${n}`} aria-label={`Step ${n} HTML`} rows={10} className="font-mono text-xs" value={step.html ?? ''} onChange={(e) => onChange({ ...step, html: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor={`text-${n}`}>Plain text (optional)</Label><Textarea id={`text-${n}`} aria-label={`Step ${n} text`} rows={3} className="font-mono text-xs" value={step.text ?? ''} onChange={(e) => onChange({ ...step, text: e.target.value || null })} /></div>
        </>
      )}
    </div>
  )
}
