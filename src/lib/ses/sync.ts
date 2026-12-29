import { prisma } from '@/lib/db/prisma'
import type { Queue } from '@/lib/queue/queue'
import { resumeStalledRuns } from '@/lib/automations/runs'
import { completeSendingCampaigns } from '@/lib/campaigns/expand'
import { cleanupAbandonedImports } from '@/lib/contacts/csv-import'
import { sweepOrganizationSegments } from '@/lib/segments/membership'
import { expireAbandonedDeliveries, resumeStuckDeliveries } from '@/lib/webhooks/delivery'
import { refreshAccount, refreshIdentity, type SetupDeps } from './setup'

const STUCK_QUEUED_MS = 5 * 60_000
const STUCK_SENDING_MS = 15 * 60_000
const MAX_REQUEUES = 10

// A row left in `sending` means a worker died mid-send; after 15 minutes it is
// requeued, accepting a rare duplicate over a permanently lost message.
export async function requeueStuckMessages(organizationId: string, queue: Queue) {
  const now = Date.now()
  const stuck = await prisma.message.findMany({
    where: {
      organizationId,
      OR: [
        {
          state: 'queued',
          updatedAt: { lt: new Date(now - STUCK_QUEUED_MS) },
          AND: [
            { OR: [{ scheduledFor: null }, { scheduledFor: { lt: new Date(now - STUCK_QUEUED_MS) } }] },
            // A paused campaign holds its messages in `queued` on purpose; resuming enqueues them.
            { OR: [{ campaignId: null }, { campaign: { state: { not: 'paused' } } }] },
          ],
        },
        { state: 'sending', updatedAt: { lt: new Date(now - STUCK_SENDING_MS) } },
      ],
    },
    select: { id: true, requeueCount: true, error: true },
    take: 500,
  })
  for (const m of stuck) {
    if (m.requeueCount >= MAX_REQUEUES) {
      await prisma.message.update({ where: { id: m.id }, data: { state: 'failed', failedAt: new Date(), error: m.error ?? 'requeue_limit_exceeded' } })
      continue
    }
    await prisma.message.update({ where: { id: m.id }, data: { state: 'queued', updatedAt: new Date(), requeueCount: { increment: 1 } } })
    await queue.enqueue('email.send', { messageId: m.id }, { singletonKey: m.id })
  }
}

export async function syncOrganization(organizationId: string, deps: SetupDeps, queue: Queue) {
  const identities = await prisma.sendingIdentity.findMany({ where: { organizationId }, select: { id: true } })
  for (const identity of identities) await refreshIdentity(organizationId, identity.id, deps)
  if (await prisma.sesConfiguration.findUnique({ where: { organizationId } })) {
    try {
      await refreshAccount(organizationId, deps)
    } catch (err) {
      console.warn(`Account refresh failed for ${organizationId}`, err)
    }
  }
  await requeueStuckMessages(organizationId, queue)
  await completeSendingCampaigns(organizationId, queue)
  await cleanupAbandonedImports(organizationId)
  await resumeStalledRuns(organizationId, queue)
  await sweepOrganizationSegments(organizationId, { queue })
  await resumeStuckDeliveries(organizationId, queue)
  await expireAbandonedDeliveries(organizationId)
}

export async function syncAllOrganizations(deps: SetupDeps, queue: Queue) {
  // A webhook endpoint is enough on its own: an organization with no SES setup still emits automation.run.*
  // events, and their deliveries need the sweeps this pass runs. A tracked segment is enough for the same
  // reason: its membership only moves when this pass runs.
  const orgs = await prisma.organization.findMany({
    where: {
      OR: [{ awsCredential: { isNot: null } }, { identities: { some: {} } }, { webhookEndpoints: { some: {} } }, { segments: { some: { tracked: true } } }],
    },
    select: { id: true },
  })
  for (const org of orgs) {
    try {
      await syncOrganization(org.id, deps, queue)
    } catch (err) {
      console.error(`Sync failed for organization ${org.id}`, err)
    }
  }
}
