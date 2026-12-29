'use client'

import { useActionState, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowDown, ArrowUp, GitBranch, Trash2 } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { CodeEditor, mergeTagPaths } from '@/components/code-editor'
import { LivePreview } from '@/components/live-preview'
import { previewRunContext } from '@/lib/campaigns/sample'
import type { AddToListStep, RemoveFromListStep, SendStep, Step, WebhookStep } from '@/lib/automations/schemas'
import { remapDelete, remapInsert, remapMove } from '@/lib/automations/remap'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { blankCondition, FilterBuilder } from '../segments/filter-builder'
import { AutomationCanvas, STEP_ICONS, STEP_LABELS, stepNodeId } from './automation-canvas'
import { saveAutomationAction, type FormState } from './actions'
import type { Trigger } from '@/lib/automations/schemas'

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
  const addListStep = (type: 'add_to_list' | 'remove_from_list') => appendStep({ type, listId: lists[0]?.id ?? '' })
  const addWebhook = () => appendStep({ type: 'webhook', url: '', secret: null })

  const previewStep = form.steps[previewIndex]?.type === 'send' ? (form.steps[previewIndex] as SendStep) : undefined
  const previewTemplate = templates.find((t) => t.id === previewStep?.templateId)
  const previewData = useMemo(() => previewRunContext({ name: form.name }, form.triggerType === 'event' ? form.triggerEvent || 'example.event' : null), [form.name, form.triggerType, form.triggerEvent])
  const trigger: Trigger =
    form.triggerType === 'event'
      ? { type: 'event', name: form.triggerEvent }
      : form.triggerType === 'list_subscribed'
        ? { type: 'list_subscribed', listId: form.triggerListId }
        : { type: form.triggerType, segmentId: form.triggerSegmentId }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
      <form action={action} className="space-y-4">
        <input type="hidden" name="id" value={form.id} />
        <input type="hidden" name="steps" value={JSON.stringify(form.steps)} />
        <div className="space-y-1"><Label htmlFor="name">Name</Label><Input id="name" name="name" placeholder="Welcome series" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="triggerType">Trigger</Label>
            <Select name="triggerType" value={form.triggerType} onValueChange={(v) => setForm({ ...form, triggerType: v as EditorTriggerType })}>
              <SelectTrigger id="triggerType" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="event">An event is recorded</SelectItem>
                <SelectItem value="list_subscribed">A contact subscribes to a list</SelectItem>
                <SelectItem value="segment_entered">A contact enters a segment</SelectItem>
                <SelectItem value="segment_exited">A contact leaves a segment</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {form.triggerType === 'event' ? (
            <div className="space-y-1"><Label htmlFor="triggerEvent">Event name</Label><Input id="triggerEvent" name="triggerEvent" placeholder="order.created" value={form.triggerEvent} onChange={(e) => setForm({ ...form, triggerEvent: e.target.value })} /></div>
          ) : form.triggerType === 'list_subscribed' ? (
            <div className="space-y-1">
              <Label htmlFor="triggerListId">List</Label>
              <Select name="triggerListId" value={form.triggerListId} onValueChange={(v) => setForm({ ...form, triggerListId: v ?? '' })}>
                <SelectTrigger id="triggerListId" className="w-full"><SelectValue placeholder="Choose a list" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Choose a list</SelectItem>
                  {lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="triggerSegmentId">Segment</Label>
              <Select name="triggerSegmentId" value={form.triggerSegmentId} onValueChange={(v) => setForm({ ...form, triggerSegmentId: v ?? '' })}>
                <SelectTrigger id="triggerSegmentId" className="w-full"><SelectValue placeholder="Choose a segment" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Choose a segment</SelectItem>
                  {segments.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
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
          <Select name="reentry" value={form.reentry} onValueChange={(v) => setForm({ ...form, reentry: v as EditorValues['reentry'] })}>
            <SelectTrigger id="reentry" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="once">Once per contact</SelectItem>
              <SelectItem value="always">Every time the trigger fires, after the previous run finished</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p className="text-xs text-muted-foreground">Verified senders: {identities.length > 0 ? identities.join(', ') : 'none yet'}</p>

        {/* On a phone the step list below already reads as the flow; the diagram's nodes would be too small to use. */}
        <div className="hidden md:block">
          <AutomationCanvas trigger={trigger} steps={form.steps} lists={lists} segments={segments} />
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Steps</legend>
          {form.steps.length === 0 && <EmptyState icon={GitBranch} title="No steps yet. Add at least one send, list or webhook step before activating." />}
          {stepError && <Alert variant="destructive"><AlertDescription>{stepError}</AlertDescription></Alert>}
          {form.steps.map((step, i) => {
            const n = i + 1
            const Icon = STEP_ICONS[step.type]
            const targetOptions = form.steps.map((_, j) => j).filter((j) => j > i)
            return (
              <div key={i} id={stepNodeId(i)} className="flex scroll-mt-4 gap-3">
                <div className="flex flex-col items-center">
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-full border bg-muted"><Icon className="size-3.5" /></div>
                  {i < form.steps.length - 1 && <div className="my-1 w-px flex-1 bg-border" />}
                </div>
                <Card className="mb-3 flex-1">
                  <CardHeader className="flex-row items-center justify-between gap-2">
                    <CardTitle>Step {n}: {STEP_LABELS[step.type]}</CardTitle>
                    <div className="flex gap-1">
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move step ${n} up`} onClick={() => moveStep(i, -1)} disabled={i === 0}><ArrowUp /></Button>
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move step ${n} down`} onClick={() => moveStep(i, 1)} disabled={i === form.steps.length - 1}><ArrowDown /></Button>
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove step ${n}`} className="text-destructive" onClick={() => removeStep(i)}><Trash2 /></Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {step.type === 'wait' ? (
                      <div className="flex gap-2 items-end">
                        <div className="space-y-1"><Label htmlFor={`wait-amount-${i}`}>Wait for</Label><Input id={`wait-amount-${i}`} type="number" min={1} aria-label={`Step ${n} wait amount`} className="w-24" value={splitSeconds(step.seconds).amount} onChange={(e) => setStep(i, { type: 'wait', seconds: Math.max(1, Number(e.target.value) || 1) * UNIT_SECONDS[splitSeconds(step.seconds).unit] })} /></div>
                        <Select value={splitSeconds(step.seconds).unit} onValueChange={(v) => setStep(i, { type: 'wait', seconds: splitSeconds(step.seconds).amount * UNIT_SECONDS[v as Unit] })}>
                          <SelectTrigger aria-label={`Step ${n} wait unit`}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="minutes">minutes</SelectItem>
                            <SelectItem value="hours">hours</SelectItem>
                            <SelectItem value="days">days</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    ) : step.type === 'send' ? (
                      <SendStepFields n={n} step={step} templates={templates} onChange={(s) => setStep(i, s)} onPreview={() => setPreviewIndex(i)} />
                    ) : step.type === 'exit' ? (
                      <p className="text-sm text-muted-foreground">End the run here.</p>
                    ) : step.type === 'add_to_list' || step.type === 'remove_from_list' ? (
                      <ListStepFields n={n} step={step} lists={lists} onChange={(s) => setStep(i, s)} />
                    ) : step.type === 'webhook' ? (
                      <WebhookStepFields n={n} step={step} onChange={(s) => setStep(i, s)} />
                    ) : (
                      <div className="space-y-3">
                        <FilterBuilder value={step.filter} onChange={(filter) => setStep(i, { ...step, filter })} lists={lists} />
                        <div className="flex flex-wrap items-center gap-3">
                          <Label htmlFor={`then-${i}`}>If it matches, go to</Label>
                          <Select value={String(step.then)} onValueChange={(v) => setStep(i, { ...step, then: Number(v) })}>
                            <SelectTrigger id={`then-${i}`}><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {targetOptions.map((j) => <SelectItem key={j} value={String(j)}>Step {j + 1}</SelectItem>)}
                              <SelectItem value={String(form.steps.length)}>End of automation</SelectItem>
                            </SelectContent>
                          </Select>
                          <Label htmlFor={`else-${i}`}>Otherwise</Label>
                          <Select value={String(step.otherwise)} onValueChange={(v) => setStep(i, { ...step, otherwise: Number(v) })}>
                            <SelectTrigger id={`else-${i}`}><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {targetOptions.map((j) => <SelectItem key={j} value={String(j)}>Step {j + 1}</SelectItem>)}
                              <SelectItem value={String(form.steps.length)}>End of automation</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )
          })}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={addSend}>Add send step</Button>
            <Button type="button" variant="outline" size="sm" onClick={addWait}>Add wait step</Button>
            <Button type="button" variant="outline" size="sm" onClick={addBranch}>Add branch step</Button>
            <Button type="button" variant="outline" size="sm" onClick={addExit}>Add exit step</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => addListStep('add_to_list')}>Add to list</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => addListStep('remove_from_list')}>Remove from list</Button>
            <Button type="button" variant="outline" size="sm" onClick={addWebhook}>Add webhook step</Button>
          </div>
          <p className="text-xs text-muted-foreground">Variables: contact.email, contact.firstName, contact.lastName, contact attributes, event.name, event.properties.*, automation.name, unsubscribeUrl (list triggers only).</p>
        </fieldset>

        {/* Pinned so a long series can be saved from wherever you are in it. */}
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t bg-background/95 py-3 backdrop-blur">
          <Button type="submit" name="intent" value="save" variant="outline" disabled={pending}>Save draft</Button>
          <Button type="submit" name="intent" value="activate" disabled={pending}>Activate</Button>
          <Link href="/automations" className="text-sm underline">Back</Link>
          {state.error && <p className="w-full text-sm text-destructive">{state.error}</p>}
          {state.ok && <p className="text-sm text-emerald-700">Saved.</p>}
        </div>
      </form>

      <div className="space-y-4">
        <div className="space-y-1">
          <Label htmlFor="previewIndex">Preview step</Label>
          <Select value={String(previewIndex)} onValueChange={(v) => setPreviewIndex(Number(v))}>
            <SelectTrigger id="previewIndex" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {form.steps.map((s, i) => (s.type === 'send' ? <SelectItem key={i} value={String(i)}>Step {i + 1}: {s.subject || '(no subject)'}</SelectItem> : null))}
            </SelectContent>
          </Select>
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

const RUN_TAGS = [...mergeTagPaths(previewRunContext({ name: '' }, 'event')), 'event.properties.']

function SendStepFields({ n, step, templates, onChange, onPreview }: { n: number; step: SendStep; templates: EditorTemplate[]; onChange: (s: SendStep) => void; onPreview: () => void }) {
  const mode = step.templateId ? 'template' : 'html'
  return (
    <div className="space-y-2" onFocus={onPreview}>
      <div className="space-y-1"><Label htmlFor={`subject-${n}`}>Subject</Label><Input id={`subject-${n}`} aria-label={`Step ${n} subject`} value={step.subject} onChange={(e) => onChange({ ...step, subject: e.target.value })} /></div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor={`from-${n}`}>From address</Label><Input id={`from-${n}`} type="email" aria-label={`Step ${n} from`} value={step.from} onChange={(e) => onChange({ ...step, from: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor={`fromName-${n}`}>From name</Label><Input id={`fromName-${n}`} aria-label={`Step ${n} from name`} value={step.fromName ?? ''} onChange={(e) => onChange({ ...step, fromName: e.target.value || null })} /></div>
      </div>
      <div className="space-y-1"><Label htmlFor={`replyTo-${n}`}>Reply-to (optional)</Label><Input id={`replyTo-${n}`} type="email" aria-label={`Step ${n} reply-to`} value={step.replyTo ?? ''} onChange={(e) => onChange({ ...step, replyTo: e.target.value || null })} /></div>
      <div className="space-y-1">
        <Label htmlFor={`content-${n}`}>Content</Label>
        <Select value={mode} onValueChange={(v) => onChange(v === 'template' ? { ...step, templateId: templates[0]?.id ?? '', html: null, text: null } : { ...step, templateId: null, html: step.html ?? '<p>Hello {{contact.firstName}}</p>' })}>
          <SelectTrigger id={`content-${n}`} aria-label={`Step ${n} content`} className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="html">Write HTML</SelectItem>
            <SelectItem value="template">Use a template</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {mode === 'template' ? (
        <Select value={step.templateId ?? ''} onValueChange={(v) => onChange({ ...step, templateId: v })}>
          <SelectTrigger aria-label={`Step ${n} template`} className="w-full"><SelectValue placeholder="Choose a template" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="">Choose a template</SelectItem>
            {templates.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : (
        <>
          <div className="space-y-1"><Label htmlFor={`html-${n}`}>HTML</Label><CodeEditor id={`html-${n}`} label={`Step ${n} HTML`} height="260px" tags={RUN_TAGS} value={step.html ?? ''} onChange={(html) => onChange({ ...step, html })} /></div>
          <div className="space-y-1"><Label htmlFor={`text-${n}`}>Plain text (optional)</Label><Textarea id={`text-${n}`} aria-label={`Step ${n} text`} rows={3} className="font-mono text-xs" value={step.text ?? ''} onChange={(e) => onChange({ ...step, text: e.target.value || null })} /></div>
        </>
      )}
    </div>
  )
}

function ListStepFields({ n, step, lists, onChange }: { n: number; step: AddToListStep | RemoveFromListStep; lists: Array<{ id: string; name: string }>; onChange: (s: AddToListStep | RemoveFromListStep) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={`list-${n}`}>{step.type === 'add_to_list' ? 'Subscribe the contact to' : 'Unsubscribe the contact from'}</Label>
      <Select value={step.listId} onValueChange={(v) => onChange({ ...step, listId: v ?? '' })}>
        <SelectTrigger id={`list-${n}`} aria-label={`Step ${n} list`} className="w-full"><SelectValue placeholder="Choose a list" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="">Choose a list</SelectItem>
          {lists.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
        </SelectContent>
      </Select>
      {step.type === 'add_to_list' && <p className="text-xs text-muted-foreground">A contact who unsubscribed from this list, or from everything, is not subscribed again.</p>}
    </div>
  )
}

function WebhookStepFields({ n, step, onChange }: { n: number; step: WebhookStep; onChange: (s: WebhookStep) => void }) {
  return (
    <div className="space-y-2">
      <div className="space-y-1"><Label htmlFor={`webhook-url-${n}`}>URL</Label><Input id={`webhook-url-${n}`} type="url" aria-label={`Step ${n} webhook URL`} placeholder="https://example.com/hooks/ravn" value={step.url} onChange={(e) => onChange({ ...step, url: e.target.value })} /></div>
      <div className="space-y-1"><Label htmlFor={`webhook-secret-${n}`}>Signing secret (optional)</Label><Input id={`webhook-secret-${n}`} aria-label={`Step ${n} webhook secret`} autoComplete="off" value={step.secret ?? ''} onChange={(e) => onChange({ ...step, secret: e.target.value || null })} /></div>
      <p className="text-xs text-muted-foreground">POSTs the contact and the triggering event as JSON. A failed request is retried a few times; if it still fails, the run fails.</p>
    </div>
  )
}
