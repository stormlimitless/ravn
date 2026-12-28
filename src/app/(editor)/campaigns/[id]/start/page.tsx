import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft, Code2, FilePlus2 } from 'lucide-react'
import { startDesignAction } from '@/app/(dashboard)/campaigns/editor/actions'
import { BLANK_LAYOUTS, PREBUILT_LAYOUTS } from '@/app/(dashboard)/campaigns/editor/palette'
import { TemplateThumbnail } from '@/app/(dashboard)/templates/template-thumbnail'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { buttonVariants } from '@/components/ui/button'
import { requireOrg } from '@/lib/auth/current-user'
import { CATALOG } from '@/lib/email/catalog'
import { prisma } from '@/lib/db/prisma'
import { cn } from '@/lib/utils'

const TABS = ['layouts', 'designed', 'saved', 'recent'] as const
type Tab = (typeof TABS)[number]

const TAB_LABELS: Record<Tab, string> = {
  layouts: 'Basic layouts',
  designed: 'Fully designed',
  saved: 'Saved templates',
  recent: 'Recently sent',
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

/** Every option is a one-field form, so picking is a POST and the server decides what it means. */
function Pick({ id, source, value, children, className }: { id: string; source: string; value: string; children: React.ReactNode; className?: string }) {
  return (
    <form action={startDesignAction} className={className}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="source" value={source} />
      <input type="hidden" name="key" value={value} />
      <button type="submit" className="group block w-full cursor-pointer text-left">{children}</button>
    </form>
  )
}

function Tile({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card transition-colors group-hover:border-primary group-hover:bg-muted/40">
      <div className="flex h-35 items-center justify-center bg-muted/40">{children}</div>
      <div className="border-t p-2.5">
        <p className="text-sm font-medium">{title}</p>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  )
}

export default async function StartCampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string | string[]; error?: string | string[] }>
}) {
  const { org } = await requireOrg()
  const { id } = await params
  const q = await searchParams
  const campaign = await prisma.campaign.findFirst({ where: { id, organizationId: org.id }, select: { id: true, name: true, state: true } })
  if (!campaign) notFound()
  if (campaign.state !== 'draft') redirect(`/campaigns/${id}`)

  const wanted = one(q.tab)
  const tab: Tab = TABS.includes(wanted as Tab) ? (wanted as Tab) : 'layouts'
  const error = one(q.error)

  const [templates, recent] = await Promise.all([
    tab === 'saved' ? prisma.template.findMany({ where: { organizationId: org.id }, orderBy: { name: 'asc' }, select: { id: true, name: true, currentVersion: { select: { html: true } } } }) : [],
    tab === 'recent'
      ? prisma.campaign.findMany({ where: { organizationId: org.id, state: 'sent', id: { not: id } }, orderBy: { completedAt: 'desc' }, take: 12, select: { id: true, name: true, html: true, completedAt: true } })
      : [],
  ])

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <Link href={`/campaigns/${id}`} aria-label="Back to the campaign" className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}><ChevronLeft /></Link>
        <p className="truncate text-sm font-semibold">{campaign.name}</p>
        <span className="text-sm text-muted-foreground">· Start from a template</span>
        <div className="ml-auto flex items-center gap-2">
          <Pick id={id} source="scratch" value="">
            <span className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'pointer-events-none')}><FilePlus2 /> Start from scratch</span>
          </Pick>
          <Pick id={id} source="code" value="">
            <span className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'pointer-events-none')}><Code2 /> Code your own</span>
          </Pick>
        </div>
      </header>

      <nav aria-label="Template sources" className="flex items-center gap-1 border-b px-3">
        {TABS.map((t) => (
          <Link
            key={t}
            href={`/campaigns/${id}/start?tab=${t}`}
            aria-current={tab === t ? 'page' : undefined}
            className={cn('-mb-px border-b-2 px-3 py-2 text-sm font-medium', tab === t ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}
          >
            {TAB_LABELS[t]}
          </Link>
        ))}
      </nav>

      <div className="flex-1 overflow-auto p-6">
        {error && <Alert variant="destructive" className="mb-4"><AlertTitle>Error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}

        {tab === 'layouts' && (
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {BLANK_LAYOUTS.map((l) => (
              <Pick key={l.id} id={id} source="layout" value={l.id}>
                <Tile title={l.label} hint="Blank layout"><l.icon className="size-10 text-muted-foreground" /></Tile>
              </Pick>
            ))}
            {PREBUILT_LAYOUTS.map((l) => (
              <Pick key={l.id} id={id} source="layout" value={l.id}>
                <Tile title={l.label} hint="Prebuilt layout"><l.icon className="size-10 text-muted-foreground" /></Tile>
              </Pick>
            ))}
          </div>
        )}

        {tab === 'designed' && (
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {CATALOG.map((t) => (
              <Pick key={t.id} id={id} source="catalog" value={t.id}>
                <Tile title={t.name} hint={t.category}><TemplateThumbnail html={t.html} /></Tile>
              </Pick>
            ))}
          </div>
        )}

        {tab === 'saved' &&
          (templates.length === 0 ? (
            <p className="text-sm text-muted-foreground">No saved templates yet. Design an email and use &ldquo;Save as a template&rdquo; in the builder.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
              {templates.map((t) => (
                <Pick key={t.id} id={id} source="template" value={t.id}>
                  <Tile title={t.name} hint="Saved template"><TemplateThumbnail html={t.currentVersion?.html} /></Tile>
                </Pick>
              ))}
            </div>
          ))}

        {tab === 'recent' &&
          (recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing sent yet. Once a campaign goes out you can start the next one from it.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
              {recent.map((c) => (
                <Pick key={c.id} id={id} source="campaign" value={c.id}>
                  <Tile title={c.name} hint={c.completedAt ? `Sent ${c.completedAt.toLocaleDateString()}` : 'Sent'}><TemplateThumbnail html={c.html} /></Tile>
                </Pick>
              ))}
            </div>
          ))}
      </div>

      <footer className="border-t px-3 py-2 text-xs text-muted-foreground">
        Whatever you pick becomes this campaign&apos;s design — you can change any of it in the builder.
      </footer>
    </div>
  )
}
