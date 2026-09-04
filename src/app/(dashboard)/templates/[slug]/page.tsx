import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page-header'
import { requireOrg } from '@/lib/auth/current-user'
import { getTemplate, listTemplateVersions } from '@/lib/email/templates'
import { TemplateEditor } from '../template-editor'

export default async function TemplatePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { org } = await requireOrg()
  const template = await getTemplate(org.id, slug)
  if (!template) notFound()
  const versions = await listTemplateVersions(org.id, slug)
  const v = template.currentVersion
  return (
    <>
      <PageHeader title={template.name} description={`Slug ${slug} · current version v${v.version}`} />
      <TemplateEditor
        mode="edit"
        initial={{ slug, name: template.name, subject: v.subject, html: v.html, text: v.text ?? '', sampleData: v.sampleData ? JSON.stringify(v.sampleData, null, 2) : '' }}
        versions={versions.map((x) => ({ version: x.version, subject: x.subject, createdAt: x.createdAt.toISOString() }))}
      />
    </>
  )
}
