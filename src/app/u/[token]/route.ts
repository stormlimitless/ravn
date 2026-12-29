import { escapeHtml, publicPage } from '@/lib/html'
import { applyUnsubscribe, describeUnsubscribe } from '@/lib/campaigns/unsubscribe'

type Params = { params: Promise<{ token: string }> }

const invalid = () => publicPage('Link not valid', '<p>This unsubscribe link is not valid or has expired.</p>', 404)

export async function GET(_req: Request, { params }: Params) {
  const { token } = await params
  const result = await describeUnsubscribe(token)
  if (!result.ok) return invalid()
  const list = escapeHtml(result.listName)
  return publicPage(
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
  return publicPage('Unsubscribed', `<p>You will no longer receive ${what}.</p>`)
}
