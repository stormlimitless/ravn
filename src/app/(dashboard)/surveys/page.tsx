import Link from 'next/link'
import { MessageSquareText } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { buttonVariants } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { listSurveys, responseCount } from '@/lib/surveys/surveys'

export default async function SurveysPage() {
  const { org } = await requireOrg()
  const page = await listSurveys(org.id, { limit: 50 })
  const counts = await responseCount(org.id, page.items.map((s) => s.id))

  return (
    <>
      <PageHeader title="Surveys" description="Ask contacts a few questions with a hosted questionnaire." actions={<Link href="/surveys/new" className={buttonVariants()}>New survey</Link>} />
      {page.items.length === 0 ? (
        <EmptyState icon={MessageSquareText} title="No surveys yet" description="Ask your contacts a few questions on a hosted page and see every answer next to who gave it." action={<Link href="/surveys/new" className={buttonVariants()}>Create a survey</Link>} />
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Status</TableHead><TableHead>Responses</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
          <TableBody>
            {page.items.map((s) => (
              <TableRow key={s.id}>
                <TableCell><Link className="underline" href={`/surveys/${s.slug}`}>{s.name}</Link><div className="text-xs text-muted-foreground">{s.slug}</div></TableCell>
                <TableCell><StateBadge value={s.status} /></TableCell>
                <TableCell className="tabular-nums">{counts.get(s.id) ?? 0}</TableCell>
                <TableCell className="text-xs">{s.createdAt.toLocaleDateString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  )
}
