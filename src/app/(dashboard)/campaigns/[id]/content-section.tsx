import { requireOrg } from '@/lib/auth/current-user'
import { parseCampaignDesign, designFromHtml } from '@/lib/campaigns/design'
import { prisma } from '@/lib/db/prisma'
import { DesignEditor } from '../editor/design-editor'
import { editorResources } from '../editor/editor-resources'

type Props = { campaignId: string; name: string; subject: string; html: string; text: string }

/**
 * The Content step of the checklist. A server component, so the editor's data (Content Studio
 * images, brand kit logos, surveys, templates) is loaded here and handed down as plain props — and
 * only when the step is actually expanded, since React never invokes a component it does not render.
 */
export async function ContentSection({ campaignId, name, subject, html, text }: Props) {
  const { org } = await requireOrg()
  const [campaign, resources, templates] = await Promise.all([
    prisma.campaign.findFirst({ where: { id: campaignId, organizationId: org.id }, select: { design: true } }),
    editorResources(org.id),
    prisma.template.findMany({ where: { organizationId: org.id }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ])

  // A draft from before the visual editor has no `design`: its blocks (or its raw html) are brought
  // across here so nothing is lost, and the first save writes the document for real.
  const stored = parseCampaignDesign(campaign?.design)
  const design = stored ?? designFromHtml(html)

  return (
    <DesignEditor
      campaignId={campaignId}
      name={name}
      subject={subject}
      initialDesign={design}
      initialText={text}
      resources={resources}
      templates={templates}
      migrated={stored === null && design.blocks.length > 0}
    />
  )
}
