import { Suspense } from 'react'
import { Plug } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { requireOrg } from '@/lib/auth/current-user'
import { formErrorMessage } from '@/lib/form-errors'
import { SOURCE_META, StudioShell } from './chrome'
import { contentHref, parseQuery, type RawQuery, type Source } from './query'
import { LogoResults, Results, ResultsFallback } from './results'

/**
 * My Products, Instagram, Giphy and Canva all need credentials this app does not hold, so they
 * get an honest not-connected state rather than invented content.
 */
function NotConnected({ source }: { source: Source }) {
  const { label, blurb } = SOURCE_META[source]
  return (
    <EmptyState
      icon={Plug}
      title={`${label} is not connected.`}
      action={
        <>
          <p className="max-w-sm text-xs text-muted-foreground">{blurb}</p>
          <Button variant="outline" disabled>Connect {label}</Button>
        </>
      }
    />
  )
}

export default async function ContentStudioPage({ searchParams }: { searchParams: Promise<RawQuery> }) {
  const { org } = await requireOrg()
  const raw = await searchParams
  const query = parseQuery(raw)
  const error = typeof raw.error === 'string' ? raw.error : undefined
  // Keyed on the whole query so a new filter re-suspends and the loading state is shown again
  // instead of the previous results lingering.
  const key = contentHref(query, { page: query.page })

  return (
    <StudioShell query={query}>
      {error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(error)}</AlertDescription></Alert>}
      {query.source === 'uploads' ? (
        <Suspense key={key} fallback={<ResultsFallback query={query} />}>
          <Results orgId={org.id} query={query} />
        </Suspense>
      ) : query.source === 'logo' ? (
        <Suspense key={key} fallback={<ResultsFallback query={query} />}>
          <LogoResults orgId={org.id} query={query} />
        </Suspense>
      ) : (
        <NotConnected source={query.source} />
      )}
    </StudioShell>
  )
}
