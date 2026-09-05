# Development

Requirements: Node 22, Docker.

    cp .env.example .env
    # fill RAVN_ENCRYPTION_KEY (32 random bytes, base64)
    docker compose up -d db
    docker compose exec db psql -U ravn -c "CREATE DATABASE ravn_test"
    npm install
    npm run db:migrate
    npm run db:test:migrate
    npm run db:seed
    npm run dev          # app on http://localhost:3000
    npm run worker       # in a second terminal

The seed creates `dev@ravn.local` / `password1234` with sample messages.

## Tests

    npm run test         # unit + integration (needs the ravn_test database)
    npm run e2e:seed && npm run e2e
    npm run e2e:reset    # empty ravn_e2e, then seed it again

`e2e:seed` only upserts. It never deletes a row and never puts a contact back
the way it found it, so whatever a spec leaves behind is still there on the
next run: a webhook endpoint subscribed to `campaign.sent`, for instance,
accumulates one copy per run, and every campaign any later spec sends then
fans out to all of them. When a run starts failing on something no spec you
changed touches, or gets slower with every repeat, `e2e:reset` is the way
out. It empties every table in the e2e database and re-seeds from scratch,
and it refuses to run against any database whose URL does not end in
`ravn_e2e`.

Stop any `npm run dev` process first: Playwright always starts its own
server against the `ravn_e2e` database, so a dev server left running on
port 3000 makes the run fail instead of silently testing the wrong
database.

Integration tests run against a real Postgres database and reset it between
tests. SES is never called: the send pipeline takes a `SesSender` and tests use
`tests/helpers/fake-ses.ts`. SNS signatures in tests are produced with a
throwaway RSA key, so the verification code path is the real one.

## Sending real email locally

The worker can talk to real SES from your machine. Save credentials under
Settings, verify an identity under Amazon SES, and send with an API key:

    curl -X POST http://localhost:3000/api/v1/emails \
      -H "Authorization: Bearer ravn_live_..." \
      -H "Content-Type: application/json" \
      -d '{"to":"you@example.com","template":"welcome","data":{"name":"Ola"}}'

Event publishing needs a public HTTPS URL for SNS to call back. For local
testing use a tunnel and set `PUBLIC_URL` to the tunnel address before
clicking "Set up event publishing".

## Campaigns locally

The seed creates a `newsletter` list with five contacts. Create a campaign on
it and click "Send now"; the worker expands it within a few seconds. Without
AWS credentials the messages stay `queued` with a `sender_unavailable` error,
which is enough to see pacing (`scheduledFor` on each message) and the report.
Unsubscribe links point at `PUBLIC_URL`, so they work at `http://localhost:3000/u/...`
when clicked from the message detail page.

The Playwright campaign spec runs `e2e/helpers/run-jobs.ts` in place of the
worker, with an in-process fake SES sender.

## Automations locally

Record an event with an API key:

    curl -X POST http://localhost:3000/api/v1/events \
      -H "Authorization: Bearer ravn_live_..." \
      -H "Content-Type: application/json" \
      -d '{"email":"contact0@example.com","name":"order.created","properties":{"total":42}}'

The worker executes runs as they come due. The Playwright helper
`e2e/helpers/run-jobs.ts` runs due automation steps in place of the worker;
pass `--skip-waits` to move every waiting run to "due now" so a wait step
can be walked without waiting for it.

## Webhooks locally

Create a webhook endpoint from the Webhooks page against a tunnel or a tool
like webhook.site, or read deliveries straight from the database with
`docker compose exec db psql -U ravn -c "select * from \"WebhookDelivery\""`.
The Playwright spec cannot reach the public internet, so
`e2e/helpers/run-jobs.ts` delivers every pending `WebhookDelivery` itself in
place of the worker, and accepts any `https://webhook.test/` URL as if it
answered 200; a real request is never made from the test run.

## Layout

    src/app        Next.js routes (dashboard, api/v1, api/ses)
    src/lib        domain code shared by app and worker
    src/worker     pg-boss handlers
    prisma         schema and migrations
    data           CSV uploads while an import runs (RAVN_DATA_DIR, ignored by git)
    tests          vitest unit and integration tests
    e2e            Playwright
    Documentation  this folder
