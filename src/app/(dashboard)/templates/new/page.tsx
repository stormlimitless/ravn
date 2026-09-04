import { PageHeader } from '@/components/page-header'
import { TemplateEditor } from '../template-editor'

const STARTER_HTML = `<!doctype html>
<html>
  <body style="font-family: sans-serif; color: #111;">
    <h1>Hello {{name}}</h1>
    <p>Thanks for signing up.</p>
  </body>
</html>`

export default function NewTemplatePage() {
  return (
    <>
      <PageHeader title="New template" />
      <TemplateEditor mode="create" initial={{ slug: '', name: '', subject: 'Welcome, {{name}}', html: STARTER_HTML, text: '', sampleData: '{\n  "name": "Ola"\n}' }} />
    </>
  )
}
