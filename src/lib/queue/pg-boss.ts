import PgBoss from 'pg-boss'
import { QUEUE_NAMES, type EnqueueOptions, type JobName, type JobPayloads, type Queue } from './queue'

export async function createPgBoss(connectionString: string): Promise<PgBoss> {
  const boss = new PgBoss({ connectionString, schema: 'pgboss' })
  boss.on('error', (err) => console.error('pg-boss error', err))
  await boss.start()
  for (const name of QUEUE_NAMES) {
    try {
      await boss.createQueue(name)
    } catch (err) {
      if (!(err instanceof Error) || !err.message.includes('already exists')) throw err
    }
  }
  return boss
}

export class PgBossQueue implements Queue {
  constructor(private boss: PgBoss) {}

  async enqueue<N extends JobName>(name: N, data: JobPayloads[N], options: EnqueueOptions = {}) {
    await this.boss.send(name, data, {
      retryLimit: options.retryLimit ?? 5,
      retryDelay: options.retryDelaySeconds ?? 30,
      retryBackoff: true,
      singletonKey: options.singletonKey,
      startAfter: options.startAfter,
      // pg-boss validates expireInSeconds even when it is undefined, so the key is only present when set.
      ...(options.expireInSeconds === undefined ? {} : { expireInSeconds: options.expireInSeconds }),
    })
  }
}
