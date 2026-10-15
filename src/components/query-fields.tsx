/**
 * A GET submit replaces the query string wholesale, so every filter worth keeping has to be
 * restated as a hidden field. The `queryRecord` helpers that produce `fields` never include the
 * page: a new search starts at one.
 */
export function QueryFields({ fields, except = [] }: { fields: Record<string, string>; except?: readonly string[] }) {
  return (
    <>
      {Object.entries(fields)
        .filter(([k]) => !except.includes(k))
        .map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
    </>
  )
}
