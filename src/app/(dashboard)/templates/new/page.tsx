import Link from 'next/link'
import { PageHeader } from '@/components/page-header'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { requireOrg } from '@/lib/auth/current-user'
import { formErrorMessage } from '@/lib/form-errors'
import { parsePickerQuery, pickerHref, type RawQuery } from '../query'
import { TabStrip } from '../tab-strip'
import { TemplateEditor } from '../template-editor'
import { CatalogPicker } from './catalog-picker'

const STARTER_HTML = `<!doctype html>
<html>
  <body style="font-family: sans-serif; color: #111;">
    <h1>Hello {{name}}</h1>
    <p>Thanks for signing up.</p>
  </body>
</html>`

export default async function NewTemplatePage({ searchParams }: { searchParams: Promise<RawQuery> }) {
  const { org } = await requireOrg()
  const raw = await searchParams
  const query = parsePickerQuery(raw)
  const error = typeof raw.error === 'string' ? raw.error : undefined

  return (
    <>
      <PageHeader title="Select a template" actions={<Link href="/templates" className="self-center text-sm font-medium text-teal-700 hover:underline dark:text-teal-400">Close</Link>} />
      {error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(error)}</AlertDescription></Alert>}
      <TabStrip
        items={[
          { href: pickerHref(query, { tab: 'catalog' }), label: 'Mailchimp templates', active: query.tab === 'catalog' },
          { href: pickerHref(query, { tab: 'code' }), label: 'Code your own', active: query.tab === 'code' },
        ]}
      />
      {query.tab === 'code' ? (
        <TemplateEditor mode="create" initial={{ slug: '', name: '', subject: 'Welcome, {{name}}', html: STARTER_HTML, text: '', sampleData: '{\n  "name": "Ola"\n}' }} />
      ) : (
        <CatalogPicker orgId={org.id} query={query} />
      )}
    </>
  )
}
