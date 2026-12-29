import { notFound } from 'next/navigation'
import { MessageSquareText } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { StateBadge } from '@/components/state-badge'
import { EmptyState } from '@/components/empty-state'
import { JsonDetails } from '@/components/json-details'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { requireOrg } from '@/lib/auth/current-user'
import { getSurveyBySlug, listResponses } from '@/lib/surveys/surveys'
import { parseSurveyQuestions } from '@/lib/surveys/schemas'
import { SurveyEditor } from '../survey-editor'
import { deleteSurveyAction } from '../actions'

export default async function SurveyDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { org } = await requireOrg()
  const survey = await getSurveyBySlug(org.id, slug)
  if (!survey) notFound()
  const responses = await listResponses(org.id, survey.id, { limit: 50 })
  const questions = parseSurveyQuestions(survey.questions)

  const publicUrl = (process.env.PUBLIC_URL ?? '').replace(/\/$/, '')
  const surveyUrl = `${publicUrl}/s/${survey.slug}`
  const iframeSnippet = `<iframe src="${surveyUrl}?embed=1" width="100%" height="480" frameborder="0"></iframe>`

  return (
    <>
      <PageHeader
        title={survey.name}
        description={`/s/${survey.slug}`}
        actions={
          <div className="flex items-center gap-2">
            <StateBadge value={survey.status} />
            <form action={deleteSurveyAction}><input type="hidden" name="id" value={survey.id} /><Button type="submit" variant="ghost" size="sm" className="text-destructive">Delete</Button></form>
          </div>
        }
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <SurveyEditor
            mode="edit"
            initial={{
              id: survey.id,
              slug: survey.slug,
              name: survey.name,
              status: survey.status,
              heading: survey.heading,
              description: survey.description ?? '',
              collectEmail: survey.collectEmail,
              thankYouMessage: survey.thankYouMessage ?? '',
            }}
            initialQuestions={questions}
          />

          <div>
            <h2 className="text-sm font-medium text-muted-foreground mb-2">Recent responses</h2>
            {responses.items.length === 0 ? (
              <EmptyState icon={MessageSquareText} title="No responses yet." />
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Answers</TableHead><TableHead>Contact</TableHead><TableHead>Submitted</TableHead></TableRow></TableHeader>
                <TableBody>
                  {responses.items.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell><JsonDetails value={r.answers} /></TableCell>
                      <TableCell className="text-xs">{r.contactId ?? '—'}</TableCell>
                      <TableCell className="text-xs">{r.createdAt.toLocaleString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Share this survey</CardTitle></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="space-y-1">
                <div className="font-medium">Hosted page</div>
                <code className="block break-all rounded bg-muted p-2 text-xs select-all">{surveyUrl}</code>
              </div>
              <div className="space-y-1">
                <div className="font-medium">Embed (iframe)</div>
                <code className="block break-all rounded bg-muted p-2 text-xs select-all">{iframeSnippet}</code>
              </div>
              {survey.status !== 'published' && <p className="text-xs text-muted-foreground">This survey is a draft — publish it before sharing any of the links above.</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}
