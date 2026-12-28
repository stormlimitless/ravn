export type JobName = 'email.send' | 'ses.event' | 'ses.sync' | 'campaign.send' | 'contacts.import' | 'automation.step' | 'webhook.deliver' | 'contacts.cleanup'

export type JobPayloads = {
  'email.send': { messageId: string }
  'ses.event': { rawId: string }
  'ses.sync': Record<string, never>
  'campaign.send': { campaignId: string }
  'contacts.import': { importId: string }
  'automation.step': { runId: string }
  'webhook.deliver': { deliveryId: string }
  'contacts.cleanup': Record<string, never>
}

export type EnqueueOptions = { retryLimit?: number; retryDelaySeconds?: number; singletonKey?: string; startAfter?: Date; expireInSeconds?: number }

export interface Queue {
  enqueue<N extends JobName>(name: N, data: JobPayloads[N], options?: EnqueueOptions): Promise<void>
}

export const QUEUE_NAMES: JobName[] = ['email.send', 'ses.event', 'ses.sync', 'campaign.send', 'contacts.import', 'automation.step', 'webhook.deliver', 'contacts.cleanup']

let override: Queue | null = null
let instance: Promise<Queue> | null = null

export function setQueue(queue: Queue | null) {
  override = queue
}

export async function getQueue(): Promise<Queue> {
  if (override) return override
  if (!instance) {
    const p = import('./pg-boss').then(async ({ createPgBoss, PgBossQueue }) => {
      const url = process.env.DATABASE_URL
      if (!url) throw new Error('DATABASE_URL is not set')
      return new PgBossQueue(await createPgBoss(url))
    })
    instance = p.catch((err) => {
      instance = null
      throw err
    })
  }
  return instance
}
