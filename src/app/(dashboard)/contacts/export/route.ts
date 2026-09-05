import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'
import { csvField } from '@/lib/csv'

export async function GET() {
  const { org } = await requireOrg()
  const rows = await prisma.contact.findMany({
    where: { organizationId: org.id },
    orderBy: { createdAt: 'desc' },
    select: { email: true, firstName: true, lastName: true, status: true, tags: true, createdAt: true },
  })
  const header = ['email', 'first_name', 'last_name', 'status', 'tags', 'created_at'].map(csvField).join(',')
  const lines = rows.map((r) => [r.email, r.firstName ?? '', r.lastName ?? '', r.status, r.tags.join(';'), r.createdAt.toISOString()].map(csvField).join(','))
  return new Response([header, ...lines].join('\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="contacts.csv"' } })
}
