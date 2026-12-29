import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { listArchive } from '@/lib/campaigns/archive'

export const dynamic = 'force-dynamic'

const DATE = new Intl.DateTimeFormat('en', { dateStyle: 'long' })

type Props = { params: Promise<{ org: string }>; searchParams: Promise<{ page?: string }> }

const pageOf = (raw: string | undefined) => Math.max(1, Math.min(10_000, Number.parseInt(raw ?? '1', 10) || 1))

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const archive = await listArchive((await params).org, 1)
  return archive ? { title: `${archive.org.name} newsletter archive`, alternates: { types: { 'application/rss+xml': `/archive/${archive.org.slug}/feed.xml` } } } : {}
}

export default async function ArchivePage({ params, searchParams }: Props) {
  const page = pageOf((await searchParams).page)
  const archive = await listArchive((await params).org, page)
  if (!archive) notFound()
  const { org, entries, hasMore } = archive
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-12 sm:py-20">
      <header className="mb-10">
        <p className="text-sm font-medium text-muted-foreground">Newsletter archive</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{org.name}</h1>
        <a href={`/archive/${org.slug}/feed.xml`} className="mt-3 inline-block text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">RSS feed</a>
      </header>
      {entries.length === 0 ? (
        <p className="text-muted-foreground">Nothing has been published here yet.</p>
      ) : (
        <ol className="divide-y border-y">
          {entries.map((e) => (
            <li key={e.id}>
              <Link href={`/archive/${org.slug}/${e.id}`} className="group flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                <span className="font-medium group-hover:underline">{e.subject || 'Untitled'}</span>
                <time dateTime={e.sentAt.toISOString()} className="shrink-0 text-sm text-muted-foreground tabular-nums">{DATE.format(e.sentAt)}</time>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {(page > 1 || hasMore) && (
        <nav className="mt-8 flex justify-between text-sm" aria-label="Pages">
          {page > 1 ? <Link href={`/archive/${org.slug}?page=${page - 1}`} className="underline">Newer</Link> : <span />}
          {hasMore && <Link href={`/archive/${org.slug}?page=${page + 1}`} className="underline">Older</Link>}
        </nav>
      )}
    </main>
  )
}
