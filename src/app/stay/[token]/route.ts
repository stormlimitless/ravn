import { escapeHtml, publicPage } from '@/lib/html'
import { describeStay, staySubscribed } from '@/lib/contacts/list-cleanup'

type Params = { params: Promise<{ token: string }> }

const invalid = () => publicPage('Link not valid', '<p>This link is not valid.</p>', 404)

// GET only asks: a link scanner fetching the URL must not count as the reader answering.
export async function GET(_req: Request, { params }: Params) {
  const { token } = await params
  const result = await describeStay(token)
  if (!result.ok) return invalid()
  return publicPage('Stay subscribed?', `<p>Keep receiving email from <strong>${escapeHtml(result.organizationName)}</strong>?</p><form method="post"><button type="submit">Keep me subscribed</button></form>`)
}

export async function POST(_req: Request, { params }: Params) {
  const { token } = await params
  const result = await staySubscribed(token)
  if (!result.ok) return invalid()
  return publicPage('Thanks', `<p>You will keep receiving email from <strong>${escapeHtml(result.organizationName)}</strong>.</p>`)
}
