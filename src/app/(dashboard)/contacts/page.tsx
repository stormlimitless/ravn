import Link from 'next/link'
import { ArrowRight, Search } from 'lucide-react'
import { FilterSelect, type FilterOption } from '@/components/filter-select'
import { PageHeader } from '@/components/page-header'
import { QueryFields } from '@/components/query-fields'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { requireOrg } from '@/lib/auth/current-user'
import { CONTACT_SORTS, contactTotals } from '@/lib/contacts/contacts'
import { listLists } from '@/lib/contacts/lists'
import { listTags } from '@/lib/contacts/tags'
import { formErrorMessage } from '@/lib/form-errors'
import { AddContactDialog } from './add-contact-dialog'
import { ContactList } from './contact-list'
import { contactsHref, parseQuery, queryRecord, SORT_LABELS, STATUS_LABELS, STATUSES, type RawQuery } from './query'

/** More tags than this in the pill turns it into a scroll; /audience/tags is the full list. */
const TAG_OPTIONS = 30

export default async function ContactsPage({ searchParams }: { searchParams: Promise<RawQuery> }) {
  const { org } = await requireOrg()
  const raw = await searchParams
  const query = parseQuery(raw)
  const error = typeof raw.error === 'string' ? raw.error : undefined
  const [totals, lists, tags] = await Promise.all([contactTotals(org.id), listLists(org.id), listTags(org.id, TAG_OPTIONS)])

  const status: FilterOption[] = [
    { value: '', label: 'All', href: contactsHref(query, { status: '' }) },
    ...STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s], href: contactsHref(query, { status: s }) })),
  ]
  const list: FilterOption[] = [
    { value: '', label: 'All', href: contactsHref(query, { list: '' }) },
    ...lists.map((l) => ({ value: l.slug, label: l.name, href: contactsHref(query, { list: l.slug }) })),
  ]
  // A tag filtered from the URL may sit outside the top slice, so it is always offered.
  const tagNames = tags.slice(0, TAG_OPTIONS).map((t) => t.name)
  const tag: FilterOption[] = [
    { value: '', label: 'All', href: contactsHref(query, { tag: '' }) },
    ...(query.tag && !tagNames.includes(query.tag) ? [query.tag] : []).concat(tagNames).map((name) => {
      const count = tags.find((t) => t.name === name)?.count
      return { value: name, label: count === undefined ? name : `${name} (${count})`, href: contactsHref(query, { tag: name }) }
    }),
  ]
  const sort: FilterOption[] = CONTACT_SORTS.map((s) => ({ value: s, label: SORT_LABELS[s], href: contactsHref(query, { sort: s }) }))
  const filtered = Boolean(query.q || query.status || query.list || query.tag) || query.sort !== 'added'

  return (
    <>
      <PageHeader
        title="Contacts"
        actions={
          <div className="flex gap-2">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- false positive: the [id] dynamic segment's wildcard regex incidentally matches this literal sibling route; a real <a> is needed for the CSV download anyway */}
            <a href="/contacts/export"><Button variant="outline">Export CSV</Button></a>
            <Link href="/contacts/import" className={buttonVariants({ variant: 'outline' })}>Import CSV</Link>
            <AddContactDialog lists={lists.map((l) => ({ slug: l.slug, name: l.name }))} />
          </div>
        }
      />
      <p className="-mt-3 mb-4 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
        <span>{totals.total} total contacts. {totals.subscribed} subscribed.</span>
        <Link href="/audience" className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">See audience analytics<ArrowRight className="size-3.5" /></Link>
      </p>
      {error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{formErrorMessage(error)}</AlertDescription></Alert>}
      <form action="/contacts" className="relative mb-3 max-w-sm">
        <QueryFields fields={queryRecord(query)} except={['q']} />
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input name="q" type="search" defaultValue={query.q} placeholder="Email starts with" aria-label="Search contacts" className="h-9 rounded-full pl-9" />
      </form>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <FilterSelect prefix="Status" value={query.status} options={status} />
        <FilterSelect prefix="List" value={query.list} options={list} disabled={lists.length === 0} />
        <FilterSelect prefix="Tag" value={query.tag} options={tag} disabled={tags.length === 0} />
        {filtered && <Link href={contactsHref(query, { q: '', status: '', list: '', tag: '', sort: 'added' })} className="px-1 text-sm text-muted-foreground hover:text-foreground hover:underline">Clear</Link>}
        <FilterSelect prefix="Sort" value={query.sort} options={sort} className="ml-auto" />
      </div>
      <ContactList orgId={org.id} query={query} />
    </>
  )
}
