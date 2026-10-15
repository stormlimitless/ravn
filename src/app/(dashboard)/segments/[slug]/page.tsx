import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page-header'
import { Sparkline } from '@/components/sparkline'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { requireOrg } from '@/lib/auth/current-user'
import { listLists } from '@/lib/contacts/lists'
import { memberCounts } from '@/lib/segments/membership'
import { segmentHistory } from '@/lib/segments/snapshots'
import { getSegmentBySlug, previewSegment, PREVIEW_LIMIT } from '@/lib/segments/segments'
import { parseFilter } from '@/lib/segments/schemas'
import { formErrorMessage } from '@/lib/form-errors'
import { SegmentEditor } from '../segment-editor'
import { trackSegmentAction } from '../actions'

function sweptAgo(at: Date | null): string {
  if (!at) return 'not swept yet'
  const minutes = Math.round((Date.now() - at.getTime()) / 60_000)
  if (minutes < 1) return 'swept just now'
  if (minutes < 60) return `swept ${minutes} minute${minutes === 1 ? '' : 's'} ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `swept ${hours} hour${hours === 1 ? '' : 's'} ago`
  const days = Math.round(hours / 24)
  return `swept ${days} day${days === 1 ? '' : 's'} ago`
}

export default async function SegmentPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string }> }) {
  const { org } = await requireOrg()
  const { slug } = await params
  const q = await searchParams
  const segment = await getSegmentBySlug(org.id, slug)
  if (!segment) notFound()
  // A filter stored by an older schema surfaces here rather than as a broken builder.
  const filter = parseFilter(segment.filter)
  const [lists, sample, counts, history] = await Promise.all([
    listLists(org.id),
    previewSegment(org.id, filter, { limit: PREVIEW_LIMIT }),
    segment.tracked ? memberCounts(org.id, [segment.id]) : null,
    segment.tracked ? segmentHistory(org.id, segment.id) : [],
  ])
  const toggle = (
    <form action={trackSegmentAction}>
      <input type="hidden" name="id" value={segment.id} />
      <input type="hidden" name="slug" value={segment.slug} />
      <input type="hidden" name="tracked" value={segment.tracked ? 'off' : 'on'} />
      <Button type="submit" size="sm" variant={segment.tracked ? 'outline' : 'default'}>
        {segment.tracked ? 'Stop tracking membership' : 'Track membership'}
      </Button>
    </form>
  )

  return (
    <>
      <PageHeader title={segment.name} description={`Segment ${segment.slug}`} actions={toggle} />
      {q.error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(q.error)}</AlertDescription></Alert>}

      {segment.tracked ? (
        <Card className="mb-6">
          <CardContent className="space-y-2">
            <div className="flex items-baseline gap-3">
              <span className="text-2xl font-semibold tabular-nums">{counts?.get(segment.id) ?? 0}</span>
              <span className="text-sm text-muted-foreground">members, {sweptAgo(segment.lastSweptAt)}</span>
            </div>
            {history.length > 1 ? (
              <Sparkline values={history.map((s) => s.size).reverse()} label={`Size of ${segment.name} over the last ${history.length} snapshots`} />
            ) : (
              <p className="text-sm text-muted-foreground">The chart appears once there is more than one snapshot to draw.</p>
            )}
            <p className="text-xs text-muted-foreground">
              Membership is swept every few minutes, so this count and any automation triggered by this segment follow a change within
              a few minutes rather than instantly. History starts when tracking starts.
            </p>
          </CardContent>
        </Card>
      ) : (
        <p className="mb-6 text-sm text-muted-foreground">
          Membership is not tracked, so this segment has no history and no automation can be triggered by contacts entering or leaving it.
        </p>
      )}

      <SegmentEditor
        initial={{ id: segment.id, name: segment.name, filter }}
        lists={lists.map((l) => ({ id: l.id, name: l.name }))}
        sample={sample.map((c) => ({ id: c.id, email: c.email }))}
      />
    </>
  )
}
