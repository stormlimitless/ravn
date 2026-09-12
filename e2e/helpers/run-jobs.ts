import 'dotenv/config'
import { prisma } from '@/lib/db/prisma'
import { MemoryQueue } from '@/lib/queue/memory'
import { setQueue } from '@/lib/queue/queue'
import { runImport } from '@/lib/contacts/csv-import'
import { completeCampaignIfDone } from '@/lib/campaigns/expand'
import { executeRun } from '@/lib/automations/runs'
import { sweepOrganizationSegments } from '@/lib/segments/membership'
import { deliverWebhook } from '@/lib/webhooks/delivery'
import type { SesSender } from '@/lib/ses/sender'
import { handleCampaignSend } from '@/worker/handlers/campaign-send'
import { handleEmailSend } from '@/worker/handlers/email-send'

// Playwright only starts the Next.js dev server, so the spec runs this script
// in place of the worker. It never talks to AWS.
let counter = 0
const sender: SesSender = { async sendEmail() { return { messageId: `e2e-${++counter}` } } }
const deps = { getSender: async () => ({ sender, configurationSetName: null }) }

async function main() {
  const skipWaits = process.argv.includes('--skip-waits')
  const queue = new MemoryQueue()
  // The webhook emit paths reach for the queue themselves rather than taking one, and without an override
  // that boots a real pg-boss whose background timers keep this script alive for ever.
  setQueue(queue)
  for (const row of await prisma.contactImport.findMany({ where: { state: 'processing' }, select: { id: true } })) await runImport(row.id)
  for (const c of await prisma.campaign.findMany({ where: { state: { in: ['scheduled', 'sending'] } }, select: { id: true } })) await handleCampaignSend({ campaignId: c.id }, { queue })
  // Behind a flag so a spec controls exactly when membership moves; the real sweep runs on the
  // five-minute organization pass, which this script does not stand in for.
  if (process.argv.includes('--sweep-segments')) {
    for (const org of await prisma.organization.findMany({ where: { segments: { some: { tracked: true } } }, select: { id: true } })) {
      await sweepOrganizationSegments(org.id, { queue })
    }
  }
  if (skipWaits) await prisma.automationRun.updateMany({ where: { state: 'running', nextAt: { gt: new Date() } }, data: { nextAt: new Date() } })
  for (const r of await prisma.automationRun.findMany({ where: { state: 'running', nextAt: { lte: new Date() }, automation: { state: 'active' } }, select: { id: true } })) await executeRun(r.id, { queue })
  for (const m of await prisma.message.findMany({ where: { state: 'queued', OR: [{ campaignId: { not: null } }, { automationRunId: { not: null } }] }, select: { id: true } })) await handleEmailSend({ messageId: m.id }, deps)
  for (const c of await prisma.campaign.findMany({ where: { state: 'sending' }, select: { id: true } })) await completeCampaignIfDone(c.id)

  const acceptLocal = (async (url: string | URL) => {
    if (String(url).startsWith('https://webhook.test/')) return new Response('ok', { status: 200 })
    return new Response('blocked', { status: 502 })
  }) as unknown as typeof globalThis.fetch
  for (const d of await prisma.webhookDelivery.findMany({ where: { state: 'pending' }, select: { id: true } })) {
    try {
      await deliverWebhook(d.id, { fetch: acceptLocal })
    } catch {
      // A failing delivery is a real outcome the spec may be asserting; the runner records it and moves on.
    }
  }
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
