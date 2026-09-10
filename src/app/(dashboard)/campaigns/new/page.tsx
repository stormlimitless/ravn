import { PageHeader } from '@/components/page-header'
import { requireOrg } from '@/lib/auth/current-user'
import { CampaignEditor } from '../campaign-editor'
import { editorData, STARTER_HTML } from '../editor-data'

export default async function NewCampaignPage() {
  const { org } = await requireOrg()
  const data = await editorData(org.id)
  return (
    <>
      <PageHeader title="New campaign" />
      <CampaignEditor
        mode="create"
        initial={{ id: '', name: '', subject: '', from: org.defaultFrom ?? '', fromName: org.defaultFromName ?? '', replyTo: '', listId: data.lists[0]?.id ?? '', segmentId: '', tagFilter: '', templateId: '', html: STARTER_HTML, text: '' }}
        {...data}
      />
    </>
  )
}
