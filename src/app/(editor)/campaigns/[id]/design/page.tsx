import { notFound, redirect } from 'next/navigation'
import { DesignEditor } from '@/app/(dashboard)/campaigns/editor/design-editor'
import { editorResources } from '@/app/(dashboard)/campaigns/editor/editor-resources'
import { requireOrg } from '@/lib/auth/current-user'
import { stripSetup } from '@/lib/campaigns/audience-targeting'
import { resolveCampaignContent } from '@/lib/campaigns/campaigns'
import { designFromHtml, parseCampaignDesign } from '@/lib/campaigns/design'
import { prisma } from '@/lib/db/prisma'

export default async function CampaignDesignPage({ params }: { params: Promise<{ id: string }> }) {
  const { org } = await requireOrg()
  const { id } = await params
  const campaign = await prisma.campaign.findFirst({ where: { id, organizationId: org.id } })
  if (!campaign) notFound()
  // Every write path refuses a campaign that has left draft, so there is no point opening on one.
  if (campaign.state !== 'draft') redirect(`/campaigns/${id}`)

  // A draft still linked to a template has no html of its own; the builder opens on a copy.
  const templateHtml = campaign.html === null && campaign.templateId ? await resolveCampaignContent(org.id, campaign).then((c) => c.html, () => null) : null
  const [resources, templates] = await Promise.all([
    editorResources(org.id),
    prisma.template.findMany({ where: { organizationId: org.id }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ])

  // A draft from before the visual editor has no `design`: its blocks (or its raw html) are brought
  // across here so nothing is lost, and the first save writes the document for real.
  const stored = parseCampaignDesign(campaign.design)
  const design = stored ?? designFromHtml(stripSetup(campaign.html ?? templateHtml ?? ''))

  return (
    <DesignEditor
      campaignId={campaign.id}
      name={campaign.name}
      subject={campaign.subject}
      initialDesign={design}
      initialText={campaign.text ?? ''}
      resources={resources}
      templates={templates}
      migrated={stored === null && design.blocks.length > 0}
    />
  )
}
