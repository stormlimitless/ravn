import { notFound } from 'next/navigation'
import { getPublishedFormBySlug } from '@/lib/forms/forms'
import { parseFormFields } from '@/lib/forms/schemas'
import { PublicFormRenderer } from './form-renderer'

// Queries Prisma at request time (the form lookup) — must never be picked up by the Docker
// build's static-generation pass, same reasoning as src/app/(auth)/login/page.tsx.
export const dynamic = 'force-dynamic'

export default async function PublicFormPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ embed?: string }> }) {
  const { slug } = await params
  const { embed } = await searchParams
  const form = await getPublishedFormBySlug(slug)
  if (!form) notFound()
  const fields = parseFormFields(form.fields)

  return (
    <div className={embed ? 'p-4' : 'flex min-h-screen items-center justify-center bg-muted p-6'}>
      <PublicFormRenderer
        slug={form.slug}
        heading={form.heading}
        description={form.description}
        submitLabel={form.submitLabel}
        collectFirstName={fields.collectFirstName}
        collectLastName={fields.collectLastName}
      />
    </div>
  )
}
