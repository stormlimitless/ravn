import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page-header'
import { requireOrg } from '@/lib/auth/current-user'
import { listLists } from '@/lib/contacts/lists'
import { getSegmentBySlug, previewSegment, PREVIEW_LIMIT } from '@/lib/segments/segments'
import { parseFilter } from '@/lib/segments/schemas'
import { SegmentEditor } from '../segment-editor'

export default async function SegmentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { org } = await requireOrg()
  const { slug } = await params
  const segment = await getSegmentBySlug(org.id, slug)
  if (!segment) notFound()
  // A filter stored by an older schema surfaces here rather than as a broken builder.
  const filter = parseFilter(segment.filter)
  const [lists, sample] = await Promise.all([listLists(org.id), previewSegment(org.id, filter, { limit: PREVIEW_LIMIT })])
  return (
    <>
      <PageHeader title={segment.name} description={`Segment ${segment.slug}`} />
      <SegmentEditor
        initial={{ id: segment.id, name: segment.name, filter }}
        lists={lists.map((l) => ({ id: l.id, name: l.name }))}
        sample={sample.map((c) => ({ id: c.id, email: c.email }))}
      />
    </>
  )
}
