import { prisma } from '@/lib/db/prisma'
import { getQueue } from '@/lib/queue/queue'
import { handleSnsMessage, parseSnsMessage, verifySnsSignature } from '@/lib/ses/sns'

export async function POST(req: Request, ctx: { params: Promise<{ orgId: string; secret: string }> }) {
  const { orgId, secret } = await ctx.params
  const config = await prisma.sesConfiguration.findUnique({ where: { organizationId: orgId }, select: { webhookSecret: true } })
  if (!config || config.webhookSecret !== secret) return new Response('Not found', { status: 404 })

  const msg = parseSnsMessage(await req.text())
  if (!msg) return new Response('Bad request', { status: 400 })

  if (!(await verifySnsSignature(msg))) {
    console.warn(`Rejected SNS message with invalid signature for org ${orgId} from ${req.headers.get('x-forwarded-for') ?? 'unknown'}`)
    return new Response('Forbidden', { status: 403 })
  }

  const { status } = await handleSnsMessage(orgId, msg, { queue: await getQueue(), fetchText: (url) => fetch(url).then((r) => r.text()) })
  return new Response(null, { status })
}
