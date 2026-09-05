import { prisma } from '@/lib/db/prisma'
import { withApiKey } from '@/lib/api/auth'
import { json } from '@/lib/api/respond'

export const GET = withApiKey('read', async (_req, ctx) => {
  const data = await prisma.sendingIdentity.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, type: true, value: true, status: true, dkimStatus: true, mailFromDomain: true, isDefault: true, createdAt: true },
  })
  return json({ data })
})
