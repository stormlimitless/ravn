import { archivedEmail } from '@/lib/campaigns/archive'
import { sandboxedEmail } from '@/lib/html'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ org: string; id: string }> }) {
  const { org, id } = await params
  const email = await archivedEmail(org, id)
  if (!email) return new Response('Not found', { status: 404 })
  return sandboxedEmail(email.html, 'public, max-age=300')
}
