import 'dotenv/config'
import { prisma } from '@/lib/db/prisma'
import { MemoryQueue } from '@/lib/queue/memory'
import { runImport } from '@/lib/contacts/csv-import'
import { completeCampaignIfDone } from '@/lib/campaigns/expand'
import { executeRun } from '@/lib/automations/runs'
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
  for (const row of await prisma.contactImport.findMany({ where: { state: 'processing' }, select: { id: true } })) await runImport(row.id)
  const queue = new MemoryQueue()
  for (const c of await prisma.campaign.findMany({ where: { state: { in: ['scheduled', 'sending'] } }, select: { id: true } })) await handleCampaignSend({ campaignId: c.id }, { queue })
  if (skipWaits) await prisma.automationRun.updateMany({ where: { state: 'running', nextAt: { gt: new Date() } }, data: { nextAt: new Date() } })
  for (const r of await prisma.automationRun.findMany({ where: { state: 'running', nextAt: { lte: new Date() }, automation: { state: 'active' } }, select: { id: true } })) await executeRun(r.id, { queue })
  for (const m of await prisma.message.findMany({ where: { state: 'queued', OR: [{ campaignId: { not: null } }, { automationRunId: { not: null } }] }, select: { id: true } })) await handleEmailSend({ messageId: m.id }, deps)
  for (const c of await prisma.campaign.findMany({ where: { state: 'sending' }, select: { id: true } })) await completeCampaignIfDone(c.id)
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
