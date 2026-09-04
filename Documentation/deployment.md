# Deployment

The provided `docker-compose.yml` runs Postgres, the app and the worker.

    cp .env.example .env
    # set RAVN_ENCRYPTION_KEY, SESSION_SECRET and PUBLIC_URL (https)
    docker compose up -d --build

Migrations run when the app container starts. Put a TLS-terminating reverse
proxy in front of port 3000; SNS will only deliver events to an HTTPS endpoint
and cookies are marked Secure when `PUBLIC_URL` starts with https.

## Environment

| Variable | Required | Purpose |
|---|---|---|
| DATABASE_URL | yes | Postgres connection string |
| RAVN_ENCRYPTION_KEY | yes | 32 bytes base64, encrypts stored AWS secrets. Losing it means re-entering credentials. |
| SESSION_SECRET | yes | Reserved for signed cookies; set to a random string |
| PUBLIC_URL | yes | External URL, used for the SNS subscription endpoint and invite links |
| ALLOW_SIGNUP | no | `false` closes open signup once the first organization exists |
| AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY | no | Fallback credentials when an organization has none stored |
| RAVN_RATE_LIMIT_PER_MINUTE | no | API requests per key per minute, default 600 |
| WORKER_SEND_CONCURRENCY | no | Parallel sends per worker process, default 5 |

## Scaling

Run more worker containers to send faster; pg-boss hands each job to one
worker. Keep `WORKER_SEND_CONCURRENCY` times the number of workers below your
SES maximum send rate or SES will throttle and the retries will slow everything
down.

## Backups

Everything lives in Postgres, including the queue. Back up the database and the
value of `RAVN_ENCRYPTION_KEY`.
