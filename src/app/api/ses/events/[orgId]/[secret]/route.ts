import { timingSafeEqual } from 'node:crypto'
import { prisma } from '@/lib/db/prisma'
import { getQueue } from '@/lib/queue/queue'
import { handleSnsMessage, parseSnsMessage, verifySnsSignature } from '@/lib/ses/sns'

export async function POST(req: Request, ctx: { params: Promise<{ orgId: string; secret: string }> }) {
  const { orgId, secret } = await ctx.params
  const config = await prisma.sesConfiguration.findUnique({ where: { organizationId: orgId }, select: { webhookSecret: true } })
  const provided = Buffer.from(secret)
  const expected = config ? Buffer.from(config.webhookSecret) : null
  if (!expected || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return new Response('Not found', { status: 404 })
  }

  const msg = parseSnsMessage(await req.text())
  if (!msg) return new Response('Bad request', { status: 400 })

  if (!(await verifySnsSignature(msg))) {
    console.warn(`Rejected SNS message with invalid signature for org ${orgId} from ${req.headers.get('x-forwarded-for') ?? 'unknown'}`)
    return new Response('Forbidden', { status: 403 })
  }

  const { status } = await handleSnsMessage(orgId, msg, {
    queue: await getQueue(),
    fetchText: (url) => fetch(url, { signal: AbortSignal.timeout(10_000) }).then((r) => r.text()),
  })
  if (status === 403) {
    console.warn(`Rejected SNS message for org ${orgId}: topic ${msg.TopicArn} does not match the configured topic`)
  }
  return new Response(null, { status })
}
