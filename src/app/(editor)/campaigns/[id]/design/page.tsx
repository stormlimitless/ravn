import { notFound, redirect } from 'next/navigation'
import { DesignEditor } from '@/app/(dashboard)/campaigns/editor/design-editor'
import { editorResources } from '@/app/(dashboard)/campaigns/editor/editor-resources'
import { requireOrg } from '@/lib/auth/current-user'
import { readSetup, stripSetup } from '@/lib/campaigns/audience-targeting'
import { resolveCampaignContent } from '@/lib/campaigns/campaigns'
import { designFromHtml, parseCampaignDesign } from '@/lib/campaigns/design'
import { designFromEmailHtml } from '@/lib/campaigns/html-to-design'
import { prisma } from '@/lib/db/prisma'

const NOTICES: Record<string, string> = { template: 'Saved as a template.' }

export default async function CampaignDesignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ error?: string | string[]; saved?: string | string[] }>
}) {
  const { org } = await requireOrg()
  const { id } = await params
  const q = await searchParams
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
  const error = one(q.error)
  const saved = one(q.saved)
  const notice = error ? { kind: 'error' as const, message: error } : saved ? { kind: 'saved' as const, message: NOTICES[saved] ?? 'Saved.' } : null
  const campaign = await prisma.campaign.findFirst({ where: { id, organizationId: org.id } })
  if (!campaign) notFound()
  // Every write path refuses a campaign that has left draft, so there is no point opening on one.
  if (campaign.state !== 'draft') redirect(`/campaigns/${id}`)

  const [resources, templates, organization] = await Promise.all([
    editorResources(org.id),
    prisma.template.findMany({ where: { organizationId: org.id }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.organization.findUniqueOrThrow({ where: { id: org.id }, select: { postalAddress: true } }),
  ])

  // A draft from before the visual editor has no `design`: its blocks (or its raw html) are brought
  // across here so nothing is lost, and the first save writes the document for real. A draft still
  // linked to a template has no html of its own either, so the builder opens on a copy of it.
  const stored = parseCampaignDesign(campaign.design)
  const templateHtml =
    stored === null && campaign.html === null && campaign.templateId
      ? await resolveCampaignContent(org.id, campaign).then((c) => c.html, () => null)
      : null
  const existing = stripSetup(campaign.html ?? templateHtml ?? '')
  const design = stored ?? designFromEmailHtml(existing) ?? designFromHtml(existing)

  return (
    <DesignEditor
      target={{ kind: 'campaign', id: campaign.id, from: campaign.from, fromName: campaign.fromName, previewText: readSetup(campaign.html).previewText }}
      name={campaign.name}
      subject={campaign.subject}
      postalAddress={organization.postalAddress}
      initialDesign={design}
      initialText={campaign.text ?? ''}
      resources={resources}
      templates={templates}
      migrated={stored === null && design.blocks.length > 0}
      notice={notice}
    />
  )
}
