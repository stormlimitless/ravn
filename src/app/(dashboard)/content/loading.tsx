import { StudioShell } from './chrome'
import { DEFAULT_QUERY } from './query'
import { ResultsFallback } from './results'

// loading.tsx cannot read searchParams, so the chrome renders in its default state and inert
// until the page itself streams in with the real query.
export default function Loading() {
  return (
    <StudioShell query={DEFAULT_QUERY} disabled>
      <ResultsFallback />
    </StudioShell>
  )
}
