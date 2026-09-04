import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'

export async function GET() {
  const { org } = await requireOrg()
  const rows = await prisma.suppression.findMany({ where: { organizationId: org.id }, orderBy: { createdAt: 'desc' } })
  const csv = ['email,reason,created_at', ...rows.map((r) => `${r.email},${r.reason},${r.createdAt.toISOString()}`)].join('\n')
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="suppressions.csv"' } })
}
