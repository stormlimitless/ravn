import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, expect, test } from 'vitest'
import type { PgBoss } from 'pg-boss'
import { createPgBoss } from '@/lib/queue/pg-boss'

const url = process.env.TEST_DATABASE_URL!
const schema = 'boss_upgrade_test'
const client = new pg.Client({ connectionString: url })
await client.connect()
const started: PgBoss[] = []

afterAll(async () => {
  await Promise.all(started.map((b) => b.stop({ graceful: false })))
  await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE; DROP SCHEMA IF EXISTS "${schema}_v10" CASCADE`)
  await client.end()
})

// The parts of a pg-boss 10 schema the upgrade reads: its version row and the job table.
async function createV10Schema() {
  await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE; DROP SCHEMA IF EXISTS "${schema}_v10" CASCADE`)
  await client.query(`
    CREATE SCHEMA "${schema}";
    CREATE TABLE "${schema}".version (version int PRIMARY KEY);
    INSERT INTO "${schema}".version VALUES (24);
    CREATE TABLE "${schema}".job (
      id uuid PRIMARY KEY, name text NOT NULL, priority int NOT NULL DEFAULT 0, data jsonb, state text NOT NULL,
      retry_limit int NOT NULL DEFAULT 2, retry_count int NOT NULL DEFAULT 0, retry_delay int NOT NULL DEFAULT 0,
      retry_backoff bool NOT NULL DEFAULT false, start_after timestamptz NOT NULL DEFAULT now(), singleton_key text,
      expire_in interval NOT NULL DEFAULT interval '15 minutes', created_on timestamptz NOT NULL DEFAULT now()
    )`)
}

test('an upgrade from pg-boss 10 keeps the jobs that had not run and drops the old schema', async () => {
  await createV10Schema()
  const later = new Date(Date.now() + 3_600_000)
  const ids = { waiting: randomUUID(), retrying: randomUUID(), active: randomUUID(), done: randomUUID(), unknown: randomUUID() }
  await client.query(
    `INSERT INTO "${schema}".job (id, name, data, state, retry_limit, start_after, singleton_key, expire_in) VALUES
      ($1, 'email.send', '{"messageId":"m1"}', 'created', 5, now(), 'm1', interval '15 minutes'),
      ($2, 'campaign.send', '{"campaignId":"c1"}', 'retry', 5, $6, 'c1:resume', interval '6 hours'),
      ($3, 'webhook.deliver', '{"deliveryId":"d1"}', 'active', 5, now(), NULL, interval '15 minutes'),
      ($4, 'email.send', '{"messageId":"m2"}', 'completed', 5, now(), NULL, interval '15 minutes'),
      ($5, 'retired.queue', '{}', 'created', 5, now(), NULL, interval '15 minutes')`,
    [ids.waiting, ids.retrying, ids.active, ids.done, ids.unknown, later],
  )

  const boss = await createPgBoss(url, schema)
  started.push(boss)

  const legacy = await client.query('SELECT 1 FROM pg_namespace WHERE nspname = $1', [`${schema}_v10`])
  expect(legacy.rowCount).toBe(0)
  const version = await client.query(`SELECT version FROM "${schema}".version`)
  expect(Number(version.rows[0].version)).toBeGreaterThan(24)

  expect(await boss.getJobById('email.send', ids.waiting)).toMatchObject({ data: { messageId: 'm1' }, state: 'created', singletonKey: 'm1', retryLimit: 5 })
  const resumed = await boss.getJobById('campaign.send', ids.retrying)
  expect(resumed).toMatchObject({ data: { campaignId: 'c1' }, state: 'created', singletonKey: 'c1:resume', expireInSeconds: 6 * 3600 })
  expect(resumed!.startAfter.getTime()).toBe(later.getTime())
  expect(await boss.getJobById('webhook.deliver', ids.active)).toMatchObject({ data: { deliveryId: 'd1' }, state: 'created' })
  expect(await boss.getJobById('email.send', ids.done)).toBeNull()
})

test('starting again on a current schema changes nothing', async () => {
  const boss = await createPgBoss(url, schema)
  started.push(boss)
  const legacy = await client.query('SELECT 1 FROM pg_namespace WHERE nspname = $1', [`${schema}_v10`])
  expect(legacy.rowCount).toBe(0)
  expect(await boss.getJobById('email.send', (await client.query(`SELECT id FROM "${schema}".job WHERE name = 'email.send' LIMIT 1`)).rows[0].id)).not.toBeNull()
})
