import 'dotenv/config'
import { runListCleanup } from '@/lib/contacts/list-cleanup'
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
import { handleWebhookDeliver } from './handlers/webhook-deliver'

async function main() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set')
  const boss = await createPgBoss(url)
  const queue = new PgBossQueue(boss)
  setQueue(queue)

  const parsedConcurrency = Number(process.env.WORKER_SEND_CONCURRENCY)
  const sendConcurrency = Number.isInteger(parsedConcurrency) && parsedConcurrency >= 1 ? parsedConcurrency : 5
  const sendDeps = { getSender: getSenderForOrganization }

  // pg-boss completes or fails a batch as a whole, so one rejection must fail the batch: the alternative
  // marks the failed job complete and discards its retries. Retries are idempotent, so a re-run is cheap.
  await boss.work<{ messageId: string }>('email.send', { batchSize: sendConcurrency }, async (jobs) => {
    await Promise.all(jobs.map((job) => handleEmailSend(job.data, sendDeps)))
  })
  // One throw fails and re-runs the whole batch, which is deliberate: handleSesEvent is idempotent, so a
  // re-run costs nothing, while resolving would mark the failed job complete and discard its retries.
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

  // One job per worker rather than a batch: a webhook step that fails must retry alone, not re-run (and
  // re-post) the webhooks of whatever runs shared its batch. Metadata carries the retry count that tells
  // a webhook step it is on its last attempt.
  for (let i = 0; i < 5; i++) {
    await boss.work<{ runId: string }, unknown, { batchSize: 1; includeMetadata: true }>('automation.step', { batchSize: 1, includeMetadata: true }, async ([job]) => {
      await handleAutomationStep(job.data, { queue }, job)
    })
  }

  await boss.work<{ deliveryId: string }>('webhook.deliver', async (jobs) => {
    for (const job of jobs) await handleWebhookDeliver(job.data)
  })

  await boss.work('contacts.cleanup', async () => {
    await runListCleanup({ queue })
  })
  await boss.schedule('contacts.cleanup', '17 * * * *')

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
