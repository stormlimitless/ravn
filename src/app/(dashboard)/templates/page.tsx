import Link from 'next/link'
import { FileText } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { requireOrg } from '@/lib/auth/current-user'
import { listTemplates } from '@/lib/email/templates'
import { TemplateThumbnail } from './template-thumbnail'

export default async function TemplatesPage() {
  const { org } = await requireOrg()
  const templates = await listTemplates(org.id)
  return (
    <>
      <PageHeader title="Templates" description="Reference a template by slug in POST /api/v1/emails." actions={<Link href="/templates/new"><Button>New template</Button></Link>} />
      {templates.length === 0 ? (
        <EmptyState icon={FileText} title="No templates yet." />
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {templates.map((t) => (
            <Link key={t.id} href={`/templates/${t.slug}`}>
              <Card className="gap-0 overflow-hidden py-0 transition-shadow hover:shadow-md">
                <div className="flex justify-center bg-muted p-3">
                  <TemplateThumbnail html={t.currentVersion?.html} />
                </div>
                <CardContent className="space-y-0.5 py-3">
                  <div className="truncate text-sm font-medium">{t.name}</div>
                  <div className="truncate text-xs text-muted-foreground">{t.currentVersion?.subject}</div>
                  <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
                    <code>{t.slug}</code>
                    <span>v{t.currentVersion?.version}</span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
