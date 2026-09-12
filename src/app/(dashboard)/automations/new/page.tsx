import { PageHeader } from '@/components/page-header'
import { requireOrg } from '@/lib/auth/current-user'
import { AutomationEditor } from '../automation-editor'
import { editorData, STARTER_HTML } from '../editor-data'

export default async function NewAutomationPage() {
  const { org } = await requireOrg()
  const data = await editorData(org.id)
  return (
    <>
      <PageHeader title="New automation" />
      <AutomationEditor
        mode="create"
        initial={{ id: '', name: '', triggerType: 'list_subscribed', triggerEvent: '', triggerListId: data.lists[0]?.id ?? '', triggerSegmentId: '', reentry: 'once', steps: [] }}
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
