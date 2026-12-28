# Webhooks

A webhook endpoint is a URL of yours that ravn calls with an HTTP POST when
something happens in your organization. Create one from the Webhooks page in
the dashboard: give it a URL and pick which event types it subscribes to.
There is no wildcard; each endpoint lists the exact types it wants, and only
those fire a delivery to it.

An endpoint URL has to be http or https and must not point at a loopback name
(`localhost`), a loopback or link-local address, or a private range:
`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`,
`169.254.0.0/16`, `0.0.0.0/8`, and `::1`, `fe80::/10` and `fc00::/7` for IPv6.
Otherwise anyone who can create an endpoint could use the delivery worker, and
the response status it records, to probe the network your deployment sits in.
The check reads the literal address in the URL and never resolves the
hostname, so it stops the obvious cases rather than every one. If you are
self-hosting and the receiver genuinely is on the same network, set
`RAVN_ALLOW_PRIVATE_WEBHOOK_URLS=true` to turn the check off.

## Event types

    message.send
    message.delivery
    message.bounce
    message.complaint
    message.reject
    message.open
    message.click
    message.renderingFailure
    message.unsubscribe
    campaign.sent
    campaign.paused
    automation.run.completed
    automation.run.failed
    automation.run.stopped

The `message.*` types mirror the SES events described under "Events" in
`architecture.md`: send, delivery, bounce, complaint, reject, open, click and
a rendering failure, one for each entry in a message's event timeline, plus
`message.unsubscribe` for a click on the unsubscribe link. `campaign.sent`
fires once, when a campaign finishes sending, and `campaign.paused` when it
is paused, by hand or because its bounce or complaint rate crossed a limit. The three `automation.run.*`
types fire when a run stops on its own: it completed its steps, it failed, or
it was stopped because the contact became undeliverable or unsubscribed.
Archiving an automation is the exception. It stops every running run at once,
as a bulk operation, and raises no `automation.run.stopped` for them: an
automation with a thousand runs in flight would otherwise turn one click into
a thousand deliveries per subscribed endpoint. If you archive automations and
care about their runs, read the run state through
`GET /api/v1/automations/{id}/runs` instead.

## Payload

Every delivery POSTs a JSON body of the same shape:

    {
      "id": "cm...",
      "type": "message.bounce",
      "createdAt": "2026-09-05T12:00:00.000Z",
      "data": { ... }
    }

`id` is the delivery's own id, `type` is one of the event types above, and
`createdAt` is when ravn recorded the event, not when it was delivered.
`data` depends on the family. For a `message.*` type other than
`message.unsubscribe` it is `{ message, occurredAt, automated, payload }`:
`message` is the same summary shape a message has in `GET /api/v1/emails`,
`occurredAt` is when SES reported the event, `automated` is true for an open or
click that came from a link scanner rather than a person (see `campaigns.md`),
and `payload` is the raw event payload SES sent.
For `message.unsubscribe` it is `{ message, list, scope }`, where `list` is
`{ id, name, slug }` and `scope` is `list` or `all`. For `campaign.sent` and
`campaign.paused` it is the same campaign shape returned by
`GET /api/v1/campaigns/{id}`. For an `automation.run.*` type it is the same
run shape returned by `GET /api/v1/automations/{id}/runs`.

## Verifying a delivery

Every request carries three headers:

    content-type: application/json
    ravn-event: message.bounce
    ravn-delivery: cm...
    ravn-signature: t=1757073600,v1=8f2b3c...

`ravn-event` repeats the payload's `type`. `ravn-delivery` repeats the
payload's `id`. `ravn-signature` is `t=<unix seconds>,v1=<hex hmac>`, where
the hmac is HMAC-SHA256 over `<timestamp>.<raw body>` keyed with the
endpoint's secret, and the raw body is the exact bytes that were sent, before
any re-parsing. Verification recomputes that hmac from the timestamp in the
header and the body you received, compares it with a constant-time equality
check, and rejects a timestamp more than five minutes away from the current
time in either direction. Node example, using the raw request body:

    const crypto = require('node:crypto')

    function verify(secret, rawBody, header) {
      const match = header.match(/^t=(\d+),v1=([0-9a-f]{64})$/)
      if (!match) return false
      const timestamp = Number(match[1])
      if (Math.abs(Date.now() / 1000 - timestamp) >= 300) return false
      const expected = crypto
        .createHmac('sha256', secret)
        .update(`${timestamp}.${rawBody}`)
        .digest('hex')
      const a = Buffer.from(expected, 'hex')
      const b = Buffer.from(match[2], 'hex')
      return a.length === b.length && crypto.timingSafeEqual(a, b)
    }

## At-least-once delivery, and deduplication

Delivery is at-least-once, not exactly-once. Internally, a delivery only
ever moves from pending to delivered once, so ravn itself never records two
successful attempts for the same row. That guard is on the database write,
not on the network call: if your endpoint accepts the POST but the response
is lost before ravn sees it, ravn will retry, and your endpoint will receive
the same delivery twice. Treat `ravn-delivery` (equivalently, the payload's
`id`) as the deduplication key, and ignore a delivery id you have already
processed.

## Retries and disabling

A delivery that does not get back a 2xx response, or that times out after
ten seconds, gets six attempts in total: the first one and five retries,
each after an exponentially rising delay off a 60 second base, so the
retries are spread over the next half hour to hour. The response body of
every attempt is stored, truncated to 2048 bytes, but only the status code
and the error text reach the dashboard and the API; reading the body itself
means querying the database. Each failure is also counted against the
endpoint; after twenty consecutive failures the endpoint is disabled
automatically and stops receiving new deliveries until you re-enable it
from the dashboard. A delivery whose HTTP request had already started when
the endpoint crossed that count finishes normally, but one still waiting on
the queue is not: when a worker picks it up it finds the endpoint disabled
and marks the delivery failed with `endpoint_disabled` rather than sending
it. Re-enabling the endpoint does not resend those; it only lets new
deliveries through.

Two sweeps recover deliveries the retry mechanism alone would not reach.
One re-enqueues a delivery that was written to the database but never made
it onto the queue, which can happen if the process crashes in between. The
other marks a delivery failed once both it and its place on the queue are
older than the whole retry budget; that covers a queue job which vanished
before the delivery recorded a single attempt as well as one that burned
through its retries without the database seeing them. Redelivering at that
age is more likely to surprise the receiver than help it.

## Redelivery

The Webhooks page lets you redeliver any delivery that has finished, whether
it was delivered or failed. A delivery still pending is refused, since it has
a queued attempt of its own and copying it would put two in flight. This
creates a new delivery row with its own id, and that new id appears both in
the `ravn-delivery` header and in the payload's `id` field of the redelivered
request. A receiver deduplicating on that id will treat it as a new event,
not a repeat of the original attempt. This is deliberate: a retry of the
same delivery keeps a stable id so retries collapse under deduplication, but
a redelivery you triggered by hand is a distinct, deliberate resend and its
body says so.

## Secrets

An endpoint's signing secret is shown once, at creation and again if you
rotate it, and is never returned by any later read: neither the dashboard
nor `GET /api/v1/webhooks/{id}` includes it. Store it when you see it. If
you lose it, rotate the endpoint to get a new one; verification against the
old secret stops immediately.

## Reading webhook data through the API

Webhook endpoints and their deliveries are read-only through the REST API in
this version; creating, editing, rotating and deleting endpoints is a
dashboard action. `GET /api/v1/webhooks` lists endpoints and
`GET /api/v1/webhooks/{id}/deliveries` lists an endpoint's deliveries,
filterable by state. See `api.md` for the exact parameters.
