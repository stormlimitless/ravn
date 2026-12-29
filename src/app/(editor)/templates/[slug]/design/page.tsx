import { notFound } from 'next/navigation'
import { DesignEditor } from '@/app/(dashboard)/campaigns/editor/design-editor'
import { editorResources } from '@/app/(dashboard)/campaigns/editor/editor-resources'
import { requireOrg } from '@/lib/auth/current-user'
import { designFromHtml, parseCampaignDesign } from '@/lib/campaigns/design'
import { designFromEmailHtml } from '@/lib/campaigns/html-to-design'
import { prisma } from '@/lib/db/prisma'
import { getTemplate } from '@/lib/email/templates'

export default async function TemplateDesignPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string | string[] }> }) {
  const { org } = await requireOrg()
  const { slug } = await params
  const { error } = await searchParams
  const template = await getTemplate(org.id, slug)
  if (!template) notFound()
  const v = template.currentVersion

  const [resources, templates, organization] = await Promise.all([
    editorResources(org.id),
    prisma.template.findMany({ where: { organizationId: org.id, NOT: { id: template.id } }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.organization.findUniqueOrThrow({ where: { id: org.id }, select: { postalAddress: true } }),
  ])

  // A template written as html opens as the blocks it reads back as, or as one Code block.
  const design = parseCampaignDesign(v.design) ?? designFromEmailHtml(v.html) ?? designFromHtml(v.html)
  const message = Array.isArray(error) ? error[0] : error

  return (
    <DesignEditor
      target={{ kind: 'template', slug }}
      name={template.name}
      subject={v.subject}
      postalAddress={organization.postalAddress}
      initialDesign={design}
      initialText={v.text ?? ''}
      resources={resources}
      templates={templates}
      migrated={false}
      notice={message ? { kind: 'error', message } : null}
    />
  )
}
