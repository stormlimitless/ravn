import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'
import { formErrorMessage } from '@/lib/form-errors'
import { ImportSteps } from './import-steps'

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { org } = await requireOrg()
  const q = await searchParams
  const imports = await prisma.contactImport.findMany({ where: { organizationId: org.id }, orderBy: { createdAt: 'desc' }, take: 20, include: { list: { select: { name: true } } } })
  return (
    <>
      <PageHeader title="Import contacts" description="Upload a CSV with a header row. You choose which columns become email, name, tags and attributes on the next step." />
      <ImportSteps current={1} />
      {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(q.error)}</AlertDescription></Alert>}
      <form method="post" action="/contacts/import/upload" encType="multipart/form-data" className="flex flex-wrap items-center gap-2 mb-8">
        <input type="file" name="file" accept=".csv,text/csv" required className="text-sm" aria-label="CSV file" />
        <Button type="submit">Upload</Button>
        <span className="text-xs text-muted-foreground">Up to 20 MB.</span>
      </form>
      {imports.length > 0 && (
        <Table>
          <TableHeader><TableRow><TableHead>File</TableHead><TableHead>State</TableHead><TableHead>List</TableHead><TableHead>Imported</TableHead><TableHead>Skipped</TableHead><TableHead>Uploaded</TableHead></TableRow></TableHeader>
          <TableBody>
            {imports.map((i) => (
              <TableRow key={i.id}>
                <TableCell><Link className="underline" href={`/contacts/import/${i.id}`}>{i.fileName}</Link></TableCell>
                <TableCell><StateBadge value={i.state} /></TableCell>
                <TableCell>{i.list?.name ?? '—'}</TableCell>
                <TableCell className="tabular-nums">{i.imported}</TableCell>
                <TableCell className="tabular-nums">{i.skipped}</TableCell>
                <TableCell className="text-xs">{i.createdAt.toLocaleString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  )
}
