import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'
import { attributeKeyFor, guessMapping, importFilePath, previewCsv, readImportErrors, SKIP_REASONS, type SkipReason } from '@/lib/contacts/csv-import'
import { listLists } from '@/lib/contacts/lists'
import { ImportForm, type Column } from '../import-form'
import { ImportProgress } from '../import-progress'
import { ImportSteps } from '../import-steps'

const SKIP_LABELS: Record<SkipReason, string> = {
  invalid: 'Missing or invalid data',
  duplicate: 'Duplicate in the file',
  role: 'Role address (noreply@, abuse@, …)',
  disposable: 'Disposable domain',
  typo: 'Misspelled domain',
  suppressed: 'On the suppression list',
}

export default async function ImportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { org } = await requireOrg()
  const row = await prisma.contactImport.findFirst({ where: { id, organizationId: org.id }, include: { list: { select: { name: true, slug: true } } } })
  if (!row) notFound()

  if (row.state === 'uploaded') {
    let preview: { headers: string[]; rows: string[][] }
    try {
      preview = await previewCsv(importFilePath(row.id))
    } catch {
      preview = { headers: [], rows: [] }
    }
    const guess = guessMapping(preview.headers)
    const columns: Column[] = preview.headers.map((header) => ({
      header,
      role: guess.email === header ? 'email' : guess.firstName === header ? 'firstName' : guess.lastName === header ? 'lastName' : guess.tags === header ? 'tags' : 'skip',
      attributeKey: attributeKeyFor(header),
    }))
    const invalidHeaders = preview.headers.some((h) => !h.trim()) || new Set(preview.headers).size !== preview.headers.length
    const lists = await listLists(org.id)
    return (
      <>
        <PageHeader title={row.fileName} description="Map the columns, pick a list, and start the import." actions={<StateBadge value={row.state} />} />
        <ImportSteps current={2} />
        {preview.headers.length === 0 ? (
          <p className="text-sm text-destructive">The file could not be read as CSV. <Link className="underline" href="/contacts/import">Upload another file.</Link></p>
        ) : invalidHeaders ? (
          <p className="text-sm text-destructive">Column headers must be unique and not empty. <Link className="underline" href="/contacts/import">Upload another file.</Link></p>
        ) : (
          <div className="space-y-8">
            <div>
              <h2 className="text-sm font-medium text-muted-foreground mb-2">First rows</h2>
              <div className="overflow-x-auto rounded border">
                <Table>
                  <TableHeader><TableRow>{preview.headers.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
                  <TableBody>{preview.rows.map((r, i) => <TableRow key={i}>{preview.headers.map((_, j) => <TableCell key={j} className="text-xs">{r[j] ?? ''}</TableCell>)}</TableRow>)}</TableBody>
                </Table>
              </div>
            </div>
            <ImportForm importId={row.id} columns={columns} lists={lists.map((l) => ({ id: l.id, name: l.name }))} />
          </div>
        )}
      </>
    )
  }

  const { counts, rows: errors } = readImportErrors(row.errors)
  const reasons = SKIP_REASONS.filter((r) => counts[r])
  return (
    <>
      <PageHeader title={row.fileName} description={row.list ? `Into list ${row.list.name}` : 'No target list'} actions={<StateBadge value={row.state} />} />
      <ImportSteps current={3} />
      <ImportProgress active={row.state === 'processing'} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <Card><CardHeader className="pb-2"><CardDescription>Rows read</CardDescription><CardTitle className="text-2xl tabular-nums sm:text-3xl">{row.total}</CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Imported</CardDescription><CardTitle className="text-2xl tabular-nums sm:text-3xl">{row.imported}</CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Skipped</CardDescription><CardTitle className="text-2xl tabular-nums sm:text-3xl">{row.skipped}</CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Status</CardDescription><CardTitle className="text-xl capitalize">{row.state === 'processing' ? 'Processing…' : row.state}</CardTitle></CardHeader>{row.finishedAt && <CardContent className="text-xs text-muted-foreground">Finished {row.finishedAt.toLocaleString()}</CardContent>}</Card>
      </div>
      {row.state === 'done' && <p className="text-sm mb-6">Imported {row.imported} contacts. <Link className="underline" href={row.list ? `/contacts?list=${row.list.slug}` : '/contacts'}>View contacts</Link></p>}
      {reasons.length > 0 && (
        <div className="mb-8">
          <h2 className="text-sm font-medium text-muted-foreground mb-2">Skipped by reason</h2>
          <Table>
            <TableHeader><TableRow><TableHead>Reason</TableHead><TableHead className="text-right">Rows</TableHead></TableRow></TableHeader>
            <TableBody>{reasons.map((r) => <TableRow key={r}><TableCell>{SKIP_LABELS[r]}</TableCell><TableCell className="text-right tabular-nums">{counts[r]}</TableCell></TableRow>)}</TableBody>
          </Table>
        </div>
      )}
      {errors.length > 0 && (
        <>
          <h2 className="text-sm font-medium text-muted-foreground mb-2">Skipped rows{errors.length >= 100 ? ' (first 100)' : ''}</h2>
          <Table>
            <TableHeader><TableRow><TableHead>Row</TableHead><TableHead>Reason</TableHead></TableRow></TableHeader>
            <TableBody>{errors.map((e, i) => <TableRow key={i}><TableCell className="tabular-nums">{e.row === 0 ? 'file' : e.row}</TableCell><TableCell className="text-xs">{e.reason}</TableCell></TableRow>)}</TableBody>
          </Table>
        </>
      )}
    </>
  )
}
