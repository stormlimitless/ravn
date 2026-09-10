import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { requireOrg } from '@/lib/auth/current-user'
import { getCampaign } from '@/lib/campaigns/campaigns'
import { CampaignEditor } from '../campaign-editor'
import { editorData } from '../editor-data'
import { CampaignReport } from '../report'

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cursor?: string; error?: string }> }) {
  const { id } = await params
  const q = await searchParams
  const { org } = await requireOrg()
  const campaign = await getCampaign(org.id, id)
  if (!campaign) notFound()

  if (campaign.state === 'draft') {
    const data = await editorData(org.id, campaign.segmentId)
    return (
      <>
        <PageHeader title={campaign.name} description="Draft" actions={<StateBadge value={campaign.state} />} />
        {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Could not send</AlertTitle><AlertDescription>{q.error}</AlertDescription></Alert>}
        <CampaignEditor
          mode="edit"
          initial={{ id: campaign.id, name: campaign.name, subject: campaign.subject, from: campaign.from, fromName: campaign.fromName ?? '', replyTo: campaign.replyTo ?? '', listId: campaign.listId, segmentId: campaign.segmentId ?? '', tagFilter: campaign.tagFilter ?? '', templateId: campaign.templateId ?? '', html: campaign.html ?? '', text: campaign.text ?? '' }}
          {...data}
        />
      </>
    )
  }

  return (
    <>
      <PageHeader title={campaign.name} description={campaign.subject} actions={<StateBadge value={campaign.state} />} />
      <CampaignReport organizationId={org.id} campaign={campaign} cursor={q.cursor} />
    </>
  )
}
