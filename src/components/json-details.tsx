export function JsonDetails({ value, label = 'details' }: { value: unknown; label?: string }) {
  return (
    <details className="group">
      <summary className="cursor-pointer text-muted-foreground marker:content-none before:content-['show_'] group-open:before:content-['hide_']">{label}</summary>
      <pre className="mt-1 max-w-xs overflow-x-auto whitespace-pre-wrap rounded bg-muted p-2 font-mono text-xs">{JSON.stringify(value, null, 2)}</pre>
    </details>
  )
}
