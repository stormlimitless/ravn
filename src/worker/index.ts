import 'dotenv/config'
import { createPgBoss, PgBossQueue } from '@/lib/queue/pg-boss'
import { setQueue } from '@/lib/queue/queue'
import { defaultSetupDeps } from '@/lib/ses/setup'
import { getSenderForOrganization } from '@/lib/ses/sender-for-org'
import { handleAutomationStep } from './handlers/automation-step'
import { handleCampaignSend } from './handlers/campaign-send'
import { handleContactsImport } from './handlers/contacts-import'
import { handleEmailSend } from './handlers/email-send'
import { handleSesEvent } from './handlers/ses-event'
import { handleSesSync } from './handlers/ses-sync'

async function main() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  const boss = await createPgBoss(url)
  const queue = new PgBossQueue(boss)
  setQueue(queue)

  const parsedConcurrency = Number(process.env.WORKER_SEND_CONCURRENCY)
  const sendConcurrency = Number.isInteger(parsedConcurrency) && parsedConcurrency >= 1 ? parsedConcurrency : 5
  const sendDeps = { getSender: getSenderForOrganization }

  await boss.work<{ messageId: string }>('email.send', { batchSize: sendConcurrency }, async (jobs) => {
    const results = await Promise.allSettled(jobs.map((job) => handleEmailSend(job.data, sendDeps)))
    if (results.every((r) => r.status === 'rejected')) throw (results[0] as PromiseRejectedResult).reason
  })
  await boss.work<{ rawId: string }>('ses.event', { batchSize: 10 }, async (jobs) => {
    for (const job of jobs) await handleSesEvent(job.data)
  })
  await boss.work('ses.sync', async () => {
    await handleSesSync(defaultSetupDeps, queue)
  })
  await boss.schedule('ses.sync', '*/5 * * * *')

  await boss.work<{ campaignId: string }>('campaign.send', async (jobs) => {
    for (const job of jobs) await handleCampaignSend(job.data, { queue })
  })

  await boss.work<{ importId: string }>('contacts.import', async (jobs) => {
    for (const job of jobs) await handleContactsImport(job.data)
  })

  await boss.work<{ runId: string }>('automation.step', { batchSize: 5 }, async (jobs) => {
    const results = await Promise.allSettled(jobs.map((job) => handleAutomationStep(job.data, { queue })))
    if (results.every((r) => r.status === 'rejected')) throw (results[0] as PromiseRejectedResult).reason
  })

  console.log(`ravn worker started (pid ${process.pid})`)

  const shutdown = async () => {
    console.log('ravn worker stopping')
    await boss.stop({ graceful: true, timeout: 30_000 })
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
