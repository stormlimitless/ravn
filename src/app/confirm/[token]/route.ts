import { confirmSubscription, describeConfirmation } from '@/lib/contacts/double-opt-in'

type Params = { params: Promise<{ token: string }> }

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

function page(title: string, body: string, status = 200): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#111}button{font:inherit;padding:.5rem 1rem;cursor:pointer}</style></head><body><h1>${escapeHtml(title)}</h1>${body}</body></html>`
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
}

const invalid = () => page('Link not valid', '<p>This confirmation link is not valid, or the subscription was cancelled.</p>', 404)

// GET only asks: link scanners fetch every URL in an email, and must not confirm on the reader's behalf.
export async function GET(_req: Request, { params }: Params) {
  const { token } = await params
  const result = await describeConfirmation(token)
  if (!result.ok) return invalid()
  const list = escapeHtml(result.listName)
  return page('Confirm your subscription', `<p>Receive email from <strong>${list}</strong>?</p><form method="post"><button type="submit">Yes, subscribe me</button></form>`)
}

export async function POST(_req: Request, { params }: Params) {
  const { token } = await params
  const result = await confirmSubscription(token)
  if (!result.ok) return invalid()
  return page('Subscribed', `<p>Thanks — you are now subscribed to <strong>${escapeHtml(result.listName)}</strong>.</p>`)
}
