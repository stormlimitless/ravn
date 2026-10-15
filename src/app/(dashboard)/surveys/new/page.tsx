import { PageHeader } from '@/components/page-header'
import { SurveyEditor } from '../survey-editor'

export default function NewSurveyPage() {
  return (
    <>
      <PageHeader title="New survey" />
      <SurveyEditor
        mode="create"
        initial={{ id: '', slug: '', name: '', status: 'draft', heading: '', description: '', collectEmail: true, thankYouMessage: '' }}
        initialQuestions={[]}
      />
    </>
  )
}
