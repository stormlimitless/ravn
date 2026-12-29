import type pg from 'pg'
import type { PgBoss } from 'pg-boss'

// pg-boss 10 left its schema at version 24, and pg-boss 11 and later only migrate from 25, so an
// existing install cannot be upgraded in place. Its schema is renamed aside, the new version installs
// a fresh one, and the jobs still waiting to run are copied across before the old schema is dropped.
const LAST_V10_VERSION = 24
const BATCH = 1000

const legacyName = (schema: string) => `${schema}_v10`
const lockKey = (schema: string) => `ravn:pg-boss-v10-upgrade:${schema}`

async function inTransaction<T>(client: pg.Client, schema: string, run: () => Promise<T>): Promise<T> {
  await client.query('BEGIN')
  try {
    // The web app and the worker both start a queue; only one of them may move the schema.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey(schema)])
    const result = await run()
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  }
}

/** Renames a pg-boss 10 schema so pg-boss can install its current one. Must run before `start()`. */
export async function retireLegacySchema(client: pg.Client, schema: string): Promise<boolean> {
  return inTransaction(client, schema, async () => {
    const { rows } = await client.query<{ found: string | null }>('SELECT to_regclass($1)::text AS found', [`"${schema}".version`])
    if (!rows[0].found) return false
    const version = await client.query<{ version: number }>(`SELECT version FROM "${schema}".version`)
    if (Number(version.rows[0]?.version) > LAST_V10_VERSION) return false
    await client.query(`ALTER SCHEMA "${schema}" RENAME TO "${legacyName(schema)}"`)
    return true
  })
}

type LegacyJob = {
  id: string
  name: string
  data: object | null
  priority: number
  retry_limit: number
  retry_delay: number
  retry_backoff: boolean
  start_after: Date
  singleton_key: string | null
  expire_seconds: number | null
}

/**
 * Copies jobs that had not finished from a retired pg-boss 10 schema into the running queue, then drops
 * the old schema, in one transaction so a crash part way leaves nothing copied twice. Returns how many
 * jobs moved.
 */
export async function moveLegacyJobs(client: pg.Client, boss: PgBoss, schema: string, queues: readonly string[]): Promise<number> {
  const legacy = legacyName(schema)
  return inTransaction(client, schema, async () => {
    const exists = await client.query('SELECT 1 FROM pg_namespace WHERE nspname = $1', [legacy])
    if (exists.rowCount === 0) return 0
    // An active job belonged to a worker that has since stopped, so it runs again like a retry would.
    const { rows } = await client.query<LegacyJob>(
      `SELECT id, name, data, priority, retry_limit, retry_delay, retry_backoff, start_after, singleton_key,
              EXTRACT(EPOCH FROM expire_in)::int AS expire_seconds
       FROM "${legacy}".job
       WHERE state IN ('created', 'retry', 'active') AND name = ANY($1)
       ORDER BY created_on`,
      [queues],
    )
    const db = { executeSql: (text: string, values?: unknown[]) => client.query(text, values) }
    for (const name of new Set(rows.map((r) => r.name))) {
      const jobs = rows.filter((r) => r.name === name)
      for (let i = 0; i < jobs.length; i += BATCH) {
        await boss.insert(
          name,
          jobs.slice(i, i + BATCH).map((j) => ({
            id: j.id,
            data: j.data ?? {},
            priority: j.priority,
            retryLimit: j.retry_limit,
            retryDelay: j.retry_delay,
            retryBackoff: j.retry_backoff,
            startAfter: j.start_after,
            ...(j.singleton_key ? { singletonKey: j.singleton_key } : {}),
            ...(j.expire_seconds ? { expireInSeconds: j.expire_seconds } : {}),
          })),
          { db },
        )
      }
    }
    await client.query(`DROP SCHEMA "${legacy}" CASCADE`)
    return rows.length
  })
}
