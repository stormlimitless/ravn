import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Blocks } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { requireOrg } from '@/lib/auth/current-user'
import { parseCampaignDesign } from '@/lib/campaigns/design'
import { getTemplate, listTemplateVersions } from '@/lib/email/templates'
import { TemplateEditor } from '../template-editor'

export default async function TemplatePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ restored?: string; error?: string }> }) {
  const { slug } = await params
  const { restored, error } = await searchParams
  const { org } = await requireOrg()
  const template = await getTemplate(org.id, slug)
  if (!template) notFound()
  const versions = await listTemplateVersions(org.id, slug)
  const v = template.currentVersion
  const builder = parseCampaignDesign(v.design) !== null
  return (
    <>
      <PageHeader
        title={template.name}
        description={`Slug ${slug} · current version v${v.version}`}
        actions={<Button variant="outline" nativeButton={false} render={<Link href={`/templates/${slug}/design`} />}><Blocks /> Edit in the builder</Button>}
      />
      {restored && <Alert className="mb-4"><AlertDescription>Version v{restored} is restored as v{v.version}.</AlertDescription></Alert>}
      {error && <Alert variant="destructive" className="mb-4"><AlertDescription>{error}</AlertDescription></Alert>}
      <TemplateEditor
        key={restored ?? 'edit'}
        mode="edit"
        builder={builder}
        initial={{ slug, name: template.name, subject: v.subject, html: v.html, text: v.text ?? '', sampleData: v.sampleData ? JSON.stringify(v.sampleData, null, 2) : '' }}
        versions={versions.map((x) => ({ version: x.version, subject: x.subject, createdAt: x.createdAt.toISOString(), builder: parseCampaignDesign(x.design) !== null }))}
      />
    </>
  )
}
