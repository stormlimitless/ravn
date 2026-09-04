import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listTemplates } from '@/lib/email/templates'

export default async function TemplatesPage() {
  const { org } = await requireOrg()
  const templates = await listTemplates(org.id)
  return (
    <>
      <PageHeader title="Templates" description="Reference a template by slug in POST /api/v1/emails." actions={<Link href="/templates/new"><Button>New template</Button></Link>} />
      {templates.length === 0 ? (
        <p className="text-sm text-muted-foreground">No templates yet.</p>
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Slug</TableHead><TableHead>Subject</TableHead><TableHead>Version</TableHead><TableHead>Updated</TableHead></TableRow></TableHeader>
          <TableBody>
            {templates.map((t) => (
              <TableRow key={t.id}>
                <TableCell><Link className="underline" href={`/templates/${t.slug}`}>{t.name}</Link></TableCell>
                <TableCell><code className="text-xs">{t.slug}</code></TableCell>
                <TableCell className="text-muted-foreground">{t.currentVersion?.subject}</TableCell>
                <TableCell>v{t.currentVersion?.version}</TableCell>
                <TableCell>{t.updatedAt.toLocaleDateString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  )
}
