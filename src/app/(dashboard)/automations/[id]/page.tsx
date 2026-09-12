import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { requireOrg } from '@/lib/auth/current-user'
import { getAutomation } from '@/lib/automations/automations'
import { parseSteps, triggerOf } from '@/lib/automations/schemas'
import { listLists } from '@/lib/contacts/lists'
import { getSegment } from '@/lib/segments/segments'
import { activateAutomationAction, archiveAutomationAction, pauseAutomationAction } from '../actions'
import { AutomationEditor } from '../automation-editor'
import { editorData, STARTER_HTML } from '../editor-data'
import { AutomationRuns } from '../runs'
import { triggerDescription } from '../trigger-text'

export default async function AutomationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ state?: string; cursor?: string; error?: string }> }) {
  const { id } = await params
  const q = await searchParams
  const { org } = await requireOrg()
  const automation = await getAutomation(org.id, id)
  if (!automation) notFound()
  const trigger = triggerOf(automation)
  const lists = await listLists(org.id)
  const triggerSegment = automation.triggerSegmentId ? await getSegment(org.id, automation.triggerSegmentId) : null
  const triggerText = triggerDescription(trigger, {
    lists: new Map(lists.map((l) => [l.id, l.name])),
    segments: new Map(triggerSegment ? [[triggerSegment.id, triggerSegment.name] as const] : []),
  })
  const actions = (
    <div className="flex items-center gap-2">
      <StateBadge value={automation.state} />
      {automation.state === 'paused' && <form action={activateAutomationAction}><input type="hidden" name="id" value={automation.id} /><Button type="submit" size="sm">Resume</Button></form>}
      {automation.state === 'active' && <form action={pauseAutomationAction}><input type="hidden" name="id" value={automation.id} /><Button type="submit" size="sm" variant="outline">Pause</Button></form>}
      {automation.state !== 'archived' && <form action={archiveAutomationAction}><input type="hidden" name="id" value={automation.id} /><Button type="submit" size="sm" variant="ghost" className="text-destructive">Archive</Button></form>}
    </div>
  )
  const errorAlert = q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Could not apply</AlertTitle><AlertDescription>{q.error}</AlertDescription></Alert>

  if (automation.state === 'draft' || automation.state === 'paused') {
    const data = await editorData(org.id, automation.triggerSegmentId)
    return (
      <>
        <PageHeader title={automation.name} description={triggerText} actions={actions} />
        {errorAlert}
        {automation.state === 'paused' && <p className="text-sm text-muted-foreground mb-4">Runs are frozen while paused. Edits apply to new runs only; Resume continues the frozen ones.</p>}
        <AutomationEditor
          mode="edit"
          initial={{
            id: automation.id,
            name: automation.name,
            triggerType: trigger.type,
            triggerEvent: trigger.type === 'event' ? trigger.name : '',
            triggerListId: trigger.type === 'list_subscribed' ? trigger.listId : '',
            triggerSegmentId: automation.triggerSegmentId ?? '',
            reentry: automation.reentry,
            steps: parseSteps(automation.steps),
          }}
          lists={data.lists}
          segments={data.segments}
          templates={data.templates}
          identities={data.identities}
          defaultFrom={data.defaultFrom}
          starterHtml={STARTER_HTML}
        />
      </>
    )
  }

  return (
    <>
      <PageHeader title={automation.name} description={triggerText} actions={actions} />
      {errorAlert}
      <AutomationRuns organizationId={org.id} automation={automation} state={q.state} cursor={q.cursor} />
    </>
  )
}
