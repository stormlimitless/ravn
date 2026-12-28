import { listArchive } from '@/lib/campaigns/archive'
import { escapeHtml } from '@/lib/html'
import { publicUrl } from '@/lib/crypto/signed-token'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ org: string }> }) {
  const archive = await listArchive((await params).org, 1)
  if (!archive) return new Response('Not found', { status: 404 })
  const { org, entries } = archive
  const home = publicUrl(`/archive/${org.slug}`)
  const items = entries
    .map((e) => {
      const link = publicUrl(`/archive/${org.slug}/${e.id}`)
      return `<item><title>${escapeHtml(e.subject)}</title><link>${escapeHtml(link)}</link><guid>${escapeHtml(link)}</guid><pubDate>${e.sentAt.toUTCString()}</pubDate></item>`
    })
    .join('')
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${escapeHtml(org.name)}</title><link>${escapeHtml(home)}</link><description>${escapeHtml(`Newsletters from ${org.name}`)}</description>${items}</channel></rss>`
  return new Response(xml, { headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'public, max-age=300' } })
}
