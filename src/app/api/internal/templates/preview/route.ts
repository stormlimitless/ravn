import { z } from 'zod'
import { getSessionUser, SESSION_COOKIE } from '@/lib/auth/session'
import { renderTemplate, TemplateRenderError } from '@/lib/email/render'

const Schema = z.object({ subject: z.string(), html: z.string(), text: z.string().nullable().optional(), data: z.record(z.string(), z.unknown()).optional() })

function cookieValue(header: string | null, name: string) {
  return header?.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1)
}

export async function POST(req: Request) {
  const origin = req.headers.get('origin')
  const expected = new URL(process.env.PUBLIC_URL ?? 'http://localhost:3000').origin
  if (origin && origin !== expected) return Response.json({ error: 'Forbidden' }, { status: 403 })
  const user = await getSessionUser(cookieValue(req.headers.get('cookie'), SESSION_COOKIE))
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  const parsed = Schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Invalid body' }, { status: 400 })
  try {
    return Response.json(renderTemplate(parsed.data, parsed.data.data ?? {}))
  } catch (err) {
    if (err instanceof TemplateRenderError) return Response.json({ error: err.message }, { status: 422 })
    throw err
  }
}
