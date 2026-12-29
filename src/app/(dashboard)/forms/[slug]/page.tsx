import { notFound } from 'next/navigation'
import { Inbox } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { JsonDetails } from '@/components/json-details'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { getFormBySlug, listSubmissions } from '@/lib/forms/forms'
import { parseFormFields } from '@/lib/forms/schemas'
import { listLists } from '@/lib/contacts/lists'
import { FormEditor } from '../form-editor'
import { deleteFormAction } from '../actions'

export default async function FormDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { org } = await requireOrg()
  const form = await getFormBySlug(org.id, slug)
  if (!form) notFound()
  const [lists, submissions] = await Promise.all([listLists(org.id), listSubmissions(org.id, form.id, { limit: 50 })])
  const fields = parseFormFields(form.fields)

  const publicUrl = (process.env.PUBLIC_URL ?? '').replace(/\/$/, '')
  const formUrl = `${publicUrl}/f/${form.slug}`
  const iframeSnippet = `<iframe src="${formUrl}?embed=1" width="100%" height="420" frameborder="0"></iframe>`
  const popupSnippet = `<script async src="${publicUrl}/ravn-popup.js" data-ravn-form="${form.slug}"></script>`

  return (
    <>
      <PageHeader
        title={form.name}
        description={`/f/${form.slug}`}
        actions={
          <div className="flex items-center gap-2">
            <StateBadge value={form.status} />
            <form action={deleteFormAction}><input type="hidden" name="id" value={form.id} /><Button type="submit" variant="ghost" size="sm" className="text-destructive">Delete</Button></form>
          </div>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <FormEditor
            mode="edit"
            initial={{
              id: form.id,
              slug: form.slug,
              name: form.name,
              status: form.status,
              heading: form.heading,
              description: form.description ?? '',
              collectFirstName: fields.collectFirstName,
              collectLastName: fields.collectLastName,
              tags: fields.tags.join(', '),
              listId: form.listId ?? '',
              redirectUrl: form.redirectUrl ?? '',
              submitLabel: form.submitLabel,
            }}
            lists={lists.map((l) => ({ id: l.id, name: l.name }))}
          />

          <div>
            <h2 className="text-sm font-medium text-muted-foreground mb-2">Recent submissions</h2>
            {submissions.items.length === 0 ? (
              <EmptyState icon={Inbox} title="No submissions yet." />
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Contact</TableHead><TableHead>Submitted</TableHead></TableRow></TableHeader>
                <TableBody>
                  {submissions.items.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell><JsonDetails value={s.data} /></TableCell>
                      <TableCell className="text-xs">{s.contactId ?? '—'}</TableCell>
                      <TableCell className="text-xs">{s.createdAt.toLocaleString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Share this form</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="space-y-1">
                <div className="font-medium">Hosted page</div>
                <code className="block break-all rounded bg-muted p-2 text-xs select-all">{formUrl}</code>
              </div>
              <div className="space-y-1">
                <div className="font-medium">Embed (iframe)</div>
                <code className="block break-all rounded bg-muted p-2 text-xs select-all">{iframeSnippet}</code>
              </div>
              <div className="space-y-1">
                <div className="font-medium">Popup</div>
                <code className="block break-all rounded bg-muted p-2 text-xs select-all">{popupSnippet}</code>
              </div>
              {form.status !== 'published' && <p className="text-xs text-muted-foreground">This form is a draft — publish it before sharing any of the links above.</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}
