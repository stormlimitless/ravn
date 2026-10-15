import { notFound } from 'next/navigation'
import { Folder } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { requireOrg } from '@/lib/auth/current-user'
import { countTargetedAudience, readSetup, resolveTargeting } from '@/lib/campaigns/audience-targeting'
import { getCampaign, resolveCampaignContent } from '@/lib/campaigns/campaigns'
import { listFolders } from '@/lib/campaigns/folders'
import { getListById } from '@/lib/contacts/lists'
import { formErrorMessage } from '@/lib/form-errors'
import { getSegment } from '@/lib/segments/segments'
import { setupData } from '../editor-data'
import { CampaignFolderPicker } from '../folder-picker'
import { CampaignReport } from '../report'
import { isSectionId } from './sections'
import { SetupChecklist } from './setup-checklist'

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cursor?: string; error?: string; saved?: string; section?: string }> }) {
  const { id } = await params
  const q = await searchParams
  const { org } = await requireOrg()
  const [campaign, folders] = await Promise.all([getCampaign(org.id, id), listFolders(org.id)])
  if (!campaign) notFound()
  const error = formErrorMessage(q.error)

  const folderRow = (
    <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
      <Folder className="size-4 text-muted-foreground" />
      <span className="text-muted-foreground">Folder</span>
      <CampaignFolderPicker campaignId={campaign.id} folderId={campaign.folderId} folders={folders.map((f) => ({ id: f.id, name: f.name }))} />
    </div>
  )

  if (campaign.state === 'draft') {
    const setup = readSetup(campaign.html)
    const [data, list, includeSegment, excludeSegment] = await Promise.all([
      setupData(org.id, [campaign.segmentId, setup.excludeKind === 'segment' ? setup.excludeValue : null]),
      getListById(org.id, campaign.listId),
      campaign.segmentId ? getSegment(org.id, campaign.segmentId) : null,
      setup.excludeKind === 'segment' && setup.excludeValue ? getSegment(org.id, setup.excludeValue) : null,
    ])
    // The recipient figure the checklist shows is the one the send uses: the live include/exclude count.
    const filter = await resolveTargeting(org.id, campaign, setup, { getSegment })
    const recipients = list ? await countTargetedAudience(filter) : 0
    // A draft still linked to a template has no html of its own; the design editor opens on a copy.
    const templateHtml = campaign.html === null && campaign.templateId ? await resolveCampaignContent(org.id, campaign).then((c) => c.html, () => null) : null

    return (
      <>
        {error && <Alert variant="destructive" className="mb-4"><AlertTitle>Could not save</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
        {q.saved === 'template' && <Alert className="mb-4"><AlertTitle>Template saved</AlertTitle><AlertDescription>The design is now available under Templates.</AlertDescription></Alert>}
        <SetupChecklist
          campaign={campaign}
          setup={setup}
          recipients={recipients}
          data={data}
          section={isSectionId(q.section) ? q.section : null}
          templateHtml={templateHtml}
          listName={list?.name ?? null}
          includeSegmentName={includeSegment?.name ?? null}
          excludeSegmentName={excludeSegment?.name ?? null}
        />
        <div className="mt-6">{folderRow}</div>
      </>
    )
  }

  return (
    <>
      <PageHeader title={campaign.name} description={campaign.subject} actions={<div className="flex gap-2"><StateBadge value={campaign.state} />{campaign.archivedAt && <StateBadge value="archived" />}</div>} />
      {error && <Alert variant="destructive" className="mb-4"><AlertTitle>Could not delete</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {folderRow}
      <CampaignReport organizationId={org.id} campaign={campaign} cursor={q.cursor} />
    </>
  )
}
