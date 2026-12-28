import { describeStay, staySubscribed } from '@/lib/contacts/list-cleanup'

type Params = { params: Promise<{ token: string }> }

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

function page(title: string, body: string, status = 200): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#111}button{font:inherit;padding:.5rem 1rem;cursor:pointer}</style></head><body><h1>${escapeHtml(title)}</h1>${body}</body></html>`
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}

const invalid = () => page('Link not valid', '<p>This link is not valid.</p>', 404)

// GET only asks: a link scanner fetching the URL must not count as the reader answering.
export async function GET(_req: Request, { params }: Params) {
  const { token } = await params
  const result = await describeStay(token)
  if (!result.ok) return invalid()
  return page('Stay subscribed?', `<p>Keep receiving email from <strong>${escapeHtml(result.organizationName)}</strong>?</p><form method="post"><button type="submit">Keep me subscribed</button></form>`)
}

export async function POST(_req: Request, { params }: Params) {
  const { token } = await params
  const result = await staySubscribed(token)
  if (!result.ok) return invalid()
  return page('Thanks', `<p>You will keep receiving email from <strong>${escapeHtml(result.organizationName)}</strong>.</p>`)
}
