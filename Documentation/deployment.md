# Deployment

The provided `docker-compose.yml` runs Postgres, the app and the worker.

    cp .env.example .env
    # set RAVN_ENCRYPTION_KEY and PUBLIC_URL (https)
    docker compose up -d --build

The compose file is a starting point, not a hardened setup: change the Postgres
password (`POSTGRES_PASSWORD` and both `DATABASE_URL` values) before exposing the
host, and set `ALLOW_SIGNUP=false` once your own organization exists, or anyone
who can reach the instance can create an account on it.

Migrations run when the app container starts. Put a TLS-terminating reverse
proxy in front of port 3000; SNS will only deliver events to an HTTPS endpoint
and cookies are marked Secure when `PUBLIC_URL` starts with https.

## Environment

| Variable | Required | Purpose |
|---|---|---|
| DATABASE_URL | yes | Postgres connection string |
| RAVN_ENCRYPTION_KEY | yes | 32 bytes base64, encrypts stored AWS secrets. Losing it means re-entering credentials. |
| PUBLIC_URL | yes | External URL, used for the SNS subscription endpoint and invite links |
| ALLOW_SIGNUP | no | `false` closes open signup once the first organization exists. An organization owner can also toggle this at runtime from Settings; the env var wins when set to `false` |
| AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY | no | Fallback credentials when an organization has none stored |
| RAVN_RATE_LIMIT_PER_MINUTE | no | API requests per key per minute, default 600 |
| WORKER_SEND_CONCURRENCY | no | Parallel sends per worker process, default 5 |
| RAVN_DATA_DIR | no | Directory for CSV uploads while an import runs. Default ./data; the compose file mounts a volume at /app/data |
| RAVN_ALLOW_PRIVATE_WEBHOOK_URLS | no | `true` lets a webhook endpoint point at a loopback or private address. Off by default; see `webhooks.md` |

## Scaling

Run more worker containers to send faster; pg-boss hands each job to one
worker. Keep `WORKER_SEND_CONCURRENCY` times the number of workers below your
SES maximum send rate or SES will throttle and the retries will slow everything
down.

## Data directory

CSV imports are written to `RAVN_DATA_DIR` until the worker has processed
them, then deleted. The app writes the file and the worker reads it, so both
containers mount the same `ravn-data` volume. Nothing in it needs backing up.

## Backups

Everything lives in Postgres, including the queue. Back up the database and the
value of `RAVN_ENCRYPTION_KEY`.

## Upgrading from v0.3.0 or earlier

Later versions run the queue on pg-boss 12, which cannot migrate the pg-boss 10
schema in place. On first start the app or worker renames the old `pgboss`
schema to `pgboss_v10`, lets pg-boss install a new one, copies every job that
had not finished (waiting, retrying or running) into it and drops the old
schema, all in one transaction. Scheduled campaigns and pending retries carry
over; finished jobs and their history do not.

Stop every old worker before starting the new version: a pg-boss 10 worker
still running would lose its schema mid-job. Take a database backup first.
