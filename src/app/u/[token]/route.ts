import { applyUnsubscribe, describeUnsubscribe } from '@/lib/campaigns/unsubscribe'

type Params = { params: Promise<{ token: string }> }

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

function page(title: string, body: string, status = 200): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#111}button{font:inherit;padding:.5rem 1rem;margin-right:.5rem;cursor:pointer}</style></head><body><h1>${escapeHtml(title)}</h1>${body}</body></html>`
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}

const invalid = () => page('Link not valid', '<p>This unsubscribe link is not valid or has expired.</p>', 404)

export async function GET(_req: Request, { params }: Params) {
  const { token } = await params
  const result = await describeUnsubscribe(token)
  if (!result.ok) return invalid()
  const list = escapeHtml(result.listName)
  return page(
    'Unsubscribe',
    `<p>Stop receiving emails from <strong>${list}</strong>?</p><form method="post"><button type="submit" name="scope" value="list">Unsubscribe from ${list}</button><button type="submit" name="scope" value="all">Unsubscribe from all emails</button></form>`,
  )
}

export async function POST(req: Request, { params }: Params) {
  const { token } = await params
  const body = await req.text().catch(() => '')
  const scope = new URLSearchParams(body).get('scope') === 'all' ? 'all' : 'list'
  const result = await applyUnsubscribe(token, scope)
  if (!result.ok) return invalid()
  const what = scope === 'all' ? 'all emails from this sender' : escapeHtml(result.listName)
  return page('Unsubscribed', `<p>You will no longer receive ${what}.</p>`)
}
