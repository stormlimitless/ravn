import { PageHeader } from '@/components/page-header'
import { requireOrg } from '@/lib/auth/current-user'
import { listLists } from '@/lib/contacts/lists'
import { SegmentEditor } from '../segment-editor'

export default async function NewSegmentPage() {
  const { org } = await requireOrg()
  const lists = await listLists(org.id)
  return (
    <>
      <PageHeader title="New segment" description="Build a filter, watch the count, and save it under a name." />
      <SegmentEditor initial={{ id: '', name: '', filter: { all: [] } }} lists={lists.map((l) => ({ id: l.id, name: l.name }))} sample={[]} />
    </>
  )
}
