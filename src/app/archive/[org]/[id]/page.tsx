import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { archivedEmail } from '@/lib/campaigns/archive'

export const dynamic = 'force-dynamic'

const DATE = new Intl.DateTimeFormat('en', { dateStyle: 'long' })

type Props = { params: Promise<{ org: string; id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { org, id } = await params
  const email = await archivedEmail(org, id)
  return email ? { title: `${email.subject} · ${email.org.name}` } : {}
}

export default async function ArchivedEmailPage({ params }: Props) {
  const { org, id } = await params
  const email = await archivedEmail(org, id)
  if (!email) notFound()
  return (
    <main className="flex min-h-screen flex-col bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-1 px-5 py-5">
          <Link href={`/archive/${email.org.slug}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> {email.org.name}</Link>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{email.subject}</h1>
          <time dateTime={email.sentAt.toISOString()} className="text-sm text-muted-foreground">{DATE.format(email.sentAt)}</time>
        </div>
      </header>
      {/* Served from its own sandboxed response, so the email's markup cannot reach this page. */}
      <iframe title={email.subject} src={`/archive/${email.org.slug}/${email.id}/email`} sandbox="allow-popups allow-popups-to-escape-sandbox" className="w-full flex-1 border-0 bg-white" style={{ minHeight: '80vh' }} />
    </main>
  )
}
