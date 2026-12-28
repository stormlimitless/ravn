import { escapeHtml, publicPage } from '@/lib/html'
import { confirmSubscription, describeConfirmation } from '@/lib/contacts/double-opt-in'

type Params = { params: Promise<{ token: string }> }

const invalid = () => publicPage('Link not valid', '<p>This confirmation link is not valid, or the subscription was cancelled.</p>', 404)

// GET only asks: link scanners fetch every URL in an email, and must not confirm on the reader's behalf.
export async function GET(_req: Request, { params }: Params) {
  const { token } = await params
  const result = await describeConfirmation(token)
  if (!result.ok) return invalid()
  const list = escapeHtml(result.listName)
  return publicPage('Confirm your subscription', `<p>Receive email from <strong>${list}</strong>?</p><form method="post"><button type="submit">Yes, subscribe me</button></form>`)
}

export async function POST(_req: Request, { params }: Params) {
  const { token } = await params
  const result = await confirmSubscription(token)
  if (!result.ok) return invalid()
  return publicPage('Subscribed', `<p>Thanks — you are now subscribed to <strong>${escapeHtml(result.listName)}</strong>.</p>`)
}
