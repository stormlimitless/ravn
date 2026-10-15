import Link from 'next/link'
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/** The page shape every offset-paged list query in lib/ returns. */
export type PageInfo = { total: number; page: number; perPage: number; pages: number }

function PageLink({ href, label, icon: Icon, disabled }: { href: string; label: string; icon: LucideIcon; disabled: boolean }) {
  if (disabled) return <Button size="icon-sm" variant="ghost" disabled aria-label={label}><Icon /></Button>
  return (
    <Link href={href} aria-label={label} className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
      <Icon className="size-4" />
    </Link>
  )
}

/**
 * Mailchimp's list footer: a result count on the left, first/prev/next/last and a typable page
 * number on the right.
 */
export function ListPagination({
  page,
  hrefFor,
  action,
  fields,
}: {
  page: PageInfo
  hrefFor: (page: number) => string
  /** Route the page-number form submits to. */
  action: string
  /** Filters restated as hidden fields, since a GET submit replaces the query string wholesale. */
  fields: Record<string, string>
}) {
  const from = page.total === 0 ? 0 : (page.page - 1) * page.perPage + 1
  const to = Math.min(page.total, page.page * page.perPage)
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-3 text-xs text-muted-foreground">
      <span className="tabular-nums">Showing results {from} - {to} of {page.total}</span>
      <div className="ml-auto flex items-center gap-1">
        <PageLink href={hrefFor(1)} label="First page" icon={ChevronsLeft} disabled={page.page <= 1} />
        <PageLink href={hrefFor(page.page - 1)} label="Previous page" icon={ChevronLeft} disabled={page.page <= 1} />
        <form action={action} className="flex items-center gap-1.5">
          {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <span>Page</span>
          <Input name="page" defaultValue={String(page.page)} aria-label="Page number" className="h-7 w-12 px-1 text-center text-xs tabular-nums" />
          <span>of <span className="tabular-nums">{page.pages}</span></span>
        </form>
        <PageLink href={hrefFor(page.page + 1)} label="Next page" icon={ChevronRight} disabled={page.page >= page.pages} />
        <PageLink href={hrefFor(page.pages)} label="Last page" icon={ChevronsRight} disabled={page.page >= page.pages} />
      </div>
    </div>
  )
}
