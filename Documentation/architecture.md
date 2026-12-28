# Architecture

ravn is one Next.js codebase that runs as two processes.

The **app** serves the dashboard, the public REST API under `/api/v1`, and the
SNS webhook under `/api/ses/events`. The **worker** (`npm run worker`) consumes
jobs from pg-boss, which stores its queue in the same Postgres database under
the `pgboss` schema. Both processes import the same code from `src/lib`.

## Sending

`POST /api/v1/emails` authenticates the API key, validates the body, renders the
template with Handlebars, checks the suppression list, and creates a `Message`
row in state `queued` before enqueuing an `email.send` job. The response is the
message id; nothing has touched SES yet. The worker claims the message by
flipping `queued` to `sending` with a conditional update, so a job delivered
twice cannot send twice. It re-checks suppression, calls SES v2 `SendEmail`
with a `ravn_message_id` tag, and stores the SES message id.

SES errors are classified in `src/lib/ses/errors.ts`. Throttling, 5xx and
network errors put the message back to `queued` and let pg-boss retry with
backoff. Everything else marks the message `failed` with the error text.

Rendering happens at request time rather than in the worker on purpose: a bad
template or missing variable is the caller's problem and should fail their HTTP
call, not a background job they cannot see.

## Events

Event publishing is set up per organization: a configuration set, an SNS topic,
an event destination and an HTTPS subscription pointing back at the app. The
webhook verifies the SNS signature, stores the raw payload in `SesEventRaw`,
enqueues a `ses.event` job and returns immediately so SNS never times out.

`src/lib/ses/events.ts` maps an event to a `MessageEvent` and a state change.
Messages are matched by the `ravn_message_id` tag with `sesMessageId` as a
fallback. Permanent bounces and complaints insert into `Suppression`; a
transient bounce only records the event. Raw rows that cannot be matched are
kept with `error = unmatched` so they can be replayed after a fix.

## Campaigns

A campaign is expanded by the worker into ordinary messages, one per contact,
in pages of 500 inside one transaction per page. The send path is unchanged
apart from the List-Unsubscribe headers and a per-message `startAfter` computed
from the organization's send-slot cursor. See `campaigns.md` for the
lifecycle, pacing and unsubscribe details.

## Automations

This is a different kind of event from the SES delivery events above:
`Event` rows are application events, recorded through `POST /api/v1/events`
about what a contact did, not what SES did with a message. An automation's
trigger (an event name or a list subscription) creates a run per contact
with a snapshot of the steps; the worker executes runs as `automation.step`
jobs, scheduling waits with `startAfter` and creating messages through the
same `createMessage` as everything else. Five workers take one
`automation.step` job each rather than one worker taking batches, because
pg-boss fails a batch as a whole and a webhook step that fails must retry
alone. See `automations.md` for the stop rules and crash handling.

An hourly `contacts.cleanup` job sends check-in emails to contacts who stopped
reading and retires the ones who do not answer, for organizations that turned
list cleanup on; `campaigns.md` describes it.

## Webhooks

Domain code that already produces a `MessageEvent`, a sent campaign or a
finished automation run also records a webhook event: a lookup for
endpoints subscribed to that type, and one `WebhookDelivery` row per
subscribed endpoint (the fan-out). The worker delivers each row as a
`webhook.deliver` job, signs the body with the endpoint's secret, retries a
failing attempt with backoff, and disables the endpoint after enough
consecutive failures. See `webhooks.md` for the payload, signature and retry
details.

## Tenancy

Every tenant table carries `organizationId`, and every function in `src/lib`
that touches tenant data takes it as the first argument. API keys resolve to an
organization; dashboard sessions resolve to a user, whose current organization
comes from the `ravn_org` cookie or the first membership.

## Credentials

AWS keys are stored per organization, encrypted with AES-256-GCM using
`RAVN_ENCRYPTION_KEY`, and decrypted only when building an SDK client. When no
row exists the SDK default credential chain is used, which is how an instance
role works.
