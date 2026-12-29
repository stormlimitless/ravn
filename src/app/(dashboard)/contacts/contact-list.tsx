import Link from 'next/link'
import { format } from 'date-fns'
import { Users } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { ListPagination } from '@/components/list-pagination'
import { StateBadge } from '@/components/state-badge'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { SelectAllRows, SelectionProvider, SelectRow } from '@/components/selection'
import { listContactPage } from '@/lib/contacts/contacts'
import { BulkContactToolbar } from './contact-selection'
import { contactsHref, queryRecord, SOURCE_LABELS, type ContactQuery } from './query'

/** Keep in sync with loading.tsx. */
export const COLUMNS = 8

const stamp = (d: Date) => format(d, 'MMM d, yyyy, h:mm a')

/** More than this and the chips wrap the row; the rest are summarised as a count. */
const TAGS_SHOWN = 3

function emptyTitle(query: ContactQuery, filtered: boolean): string {
  if (query.q) return `No contacts match “${query.q}”.`
  if (query.tag) return `No contacts are tagged “${query.tag}”.`
  // Without this the first thing a new organization reads is that its filters matched nothing.
  return filtered ? 'No contacts match these filters.' : 'No contacts yet.'
}

export async function ContactList({ orgId, query }: { orgId: string; query: ContactQuery }) {
  const page = await listContactPage(orgId, {
    search: query.q || undefined,
    status: query.status || undefined,
    list: query.list || undefined,
    tag: query.tag || undefined,
    sort: query.sort,
    page: query.page,
  })

  if (page.items.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title={emptyTitle(query, Boolean(query.q || query.status || query.list || query.tag))}
        action={<Link href="/contacts/import" className={buttonVariants({ variant: 'outline' })}>Import CSV</Link>}
      />
    )
  }

  return (
    <>
      <SelectionProvider rows={page.items.map((c) => c.id)}>
        <BulkContactToolbar />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8"><SelectAllRows label="contact" /></TableHead>
              <TableHead>Email address</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Tags</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Added</TableHead>
              <TableHead>Last changed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.items.map((c) => {
              const name = [c.firstName, c.lastName].filter(Boolean).join(' ')
              return (
                <TableRow key={c.id}>
                  <TableCell><SelectRow id={c.id} label={c.email} /></TableCell>
                  <TableCell><Link href={`/contacts/${c.id}`} className="font-medium hover:underline">{c.email}</Link></TableCell>
                  <TableCell>{name || <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell><StateBadge value={c.status} /></TableCell>
                  <TableCell>
                    {c.tags.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span className="flex flex-wrap gap-1">
                        {c.tags.slice(0, TAGS_SHOWN).map((t) => (
                          <Link key={t} href={contactsHref(query, { tag: t })}><Badge variant="secondary">{t}</Badge></Link>
                        ))}
                        {c.tags.length > TAGS_SHOWN && <span className="text-xs text-muted-foreground">+{c.tags.length - TAGS_SHOWN}</span>}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{SOURCE_LABELS[c.source]}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{stamp(c.createdAt)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{stamp(c.updatedAt)}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </SelectionProvider>
      <ListPagination page={page} hrefFor={(p) => contactsHref(query, { page: p })} action="/contacts" fields={queryRecord(query)} />
    </>
  )
}
