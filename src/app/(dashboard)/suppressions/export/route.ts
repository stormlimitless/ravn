import { prisma } from '@/lib/db/prisma'
import { requireOrg } from '@/lib/auth/current-user'
import { csvField } from '@/lib/csv'

export async function GET() {
  const { org } = await requireOrg()
  const rows = await prisma.suppression.findMany({ where: { organizationId: org.id }, orderBy: { createdAt: 'desc' } })
  const header = ['email', 'reason', 'created_at'].map(csvField).join(',')
  const csv = [header, ...rows.map((r) => [csvField(r.email), csvField(r.reason), csvField(r.createdAt.toISOString())].join(','))].join('\n')
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="suppressions.csv"' } })
}
