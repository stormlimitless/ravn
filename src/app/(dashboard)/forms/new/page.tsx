import { PageHeader } from '@/components/page-header'
import { requireOrg } from '@/lib/auth/current-user'
import { listLists } from '@/lib/contacts/lists'
import { FormEditor } from '../form-editor'

export default async function NewFormPage() {
  const { org } = await requireOrg()
  const lists = await listLists(org.id)
  return (
    <>
      <PageHeader title="New form" />
      <FormEditor
        mode="create"
        initial={{ id: '', slug: '', name: '', status: 'draft', heading: '', description: '', collectFirstName: false, collectLastName: false, tags: '', listId: '', redirectUrl: '', submitLabel: 'Subscribe' }}
        lists={lists.map((l) => ({ id: l.id, name: l.name }))}
      />
    </>
  )
}
