import { queryRecord, type ContactQuery } from './query'

/**
 * A GET submit replaces the query string wholesale, so every filter worth keeping has to be
 * restated as a hidden field. `page` is never carried by `queryRecord`: a new search starts at one.
 */
export function QueryFields({ query, except = [] }: { query: ContactQuery; except?: readonly string[] }) {
  return (
    <>
      {Object.entries(queryRecord(query))
        .filter(([k]) => !except.includes(k))
        .map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
    </>
  )
}
