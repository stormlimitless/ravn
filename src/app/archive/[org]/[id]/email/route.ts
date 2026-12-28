import { archivedEmail } from '@/lib/campaigns/archive'

export const dynamic = 'force-dynamic'

/**
 * The email's own html. It is the organization's markup on this app's origin, so the CSP sandbox
 * gives it an opaque origin: no scripts, no cookies, no reaching back into the dashboard.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params
  const email = await archivedEmail(org, id)
  if (!email) return new Response('Not found', { status: 404 })
  // Links open in a new tab instead of inside the frame.
  const html = email.html.replace(/<head(\s[^>]*)?>/i, (m) => `${m}<base target="_blank">`)
  return new Response(html.includes('<base target') ? html : `<base target="_blank">${html}`, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "sandbox allow-popups allow-popups-to-escape-sandbox; script-src 'none'; object-src 'none'",
      'x-content-type-options': 'nosniff',
      'cache-control': 'public, max-age=300',
    },
  })
}
