# Events and automations

## Events

`POST /api/v1/events` records that a contact did something: `{ "email":
"ola@example.com", "name": "order.created", "properties": { "total": 42 } }`.
The name is lowercase letters, digits, dots and underscores, starting with a
letter, up to 64 characters long; properties are a JSON object of at most 16
KB and are stored as given. When no contact with that email exists one is
created, so a receipt automation can start on a customer's first purchase.
Pass an `idempotencyKey` when your app retries: the same key returns the
existing event instead of a duplicate. `POST /api/v1/events/batch` records up
to 100 the same way, one result per input, so a bad event in the batch does
not fail the others.

A returned event carries `id`, `contactId`, `name`, `properties`,
`occurredAt` and `createdAt`. `GET /api/v1/events`, which lists across
contacts, also includes `email` so an entry can be read without a separate
contact lookup.

These are events your application records about a contact, not the SES
delivery events (delivered, bounced, opened, clicked) described under
"Events" in `architecture.md` — those come from Amazon SES about a message,
these come from your code about a customer.

Events are append-only. They appear on the contact page, on the Events page,
and through `GET /api/v1/events`.

## Automations

An automation is a trigger followed by ordered steps. The trigger is one of
four:

- an event by name, such as `order.created`;
- a contact becoming subscribed to a list, whether through the API, an
  import, `POST /lists/{slug}/contacts` or the dashboard;
- a contact **entering** a segment;
- a contact **leaving** a segment.

The two segment triggers are **not real-time**. Segment membership is
maintained by a sweep that runs every five minutes, so a run starts within a
sweep interval of the contact entering or leaving, not at the moment they do.
Do not build anything that needs a run within seconds on one of them.

Activating a segment-triggered automation turns membership tracking on for
that segment, and the first sweep afterwards is a seed: contacts already in
the segment do not count as entering it, so nothing starts for them. Editing
the segment's filter re-seeds it the same way, so redefining a segment never
starts a flood of runs. `segments.md` has the full rule. If you are already
tracking the maximum of 20 segments, activation is refused rather than
producing an automation that can never start a run.

Entry follows the same status rule as a list subscription: a contact who is
unsubscribed, bounced, complained or `inactive` (retired by list cleanup, see
`campaigns.md`) starts no run. Leaving is different — only
bounced and complained contacts are excluded, because an unsubscribed contact
dropping out of a segment is exactly what a lapsed-contact automation exists
to hear about. Event triggers follow the leaving rule too: an `inactive`
contact the application records an event for still starts runs and gets
their sends, since the event says they are using the product.

Deleting a segment that any automation is triggered on is refused, whatever
that automation's state.

Steps are a wait (60 seconds to 90 days), an email (a template or inline
HTML, with the subject on the step), a branch, an exit, adding the contact to
a list, removing them from one, or a webhook, up to 50 steps per automation.
Activation needs at least one email, list or webhook step, and checks every
send step the way campaign scheduling does: the from address must belong to a
verified identity, the template must exist, and the content must render with
a sample contact.

A branch step carries a filter — the same filter grammar segments use, see
`segments.md` — and two targets: where the run goes when the contact matches,
and where it goes when the contact does not. Both targets are absolute step
numbers and must point **forward**, at most to one past the last step, which
means "the end of the automation". Forward-only targets are what guarantee a
run terminates: a run can only ever move further down the steps, never back.
Editing an automation's steps repoints existing branches to follow the change,
and a deletion that would orphan a branch's target is refused rather than
silently repointed.

An exit step ends the run there and marks it completed. A branch costs no
wait: the run evaluates the filter and carries straight on at the target.

### List steps

`{ "type": "add_to_list", "listId": "..." }` subscribes the run's contact to
a list, exactly as `POST /lists/{slug}/contacts` does: a contact who already
has a membership on that list keeps it as it is, so someone who unsubscribed
from the list is **not** subscribed again, and a contact who is unsubscribed,
bounced or complained globally is not put on a new list. A new subscription
starts any automation triggered on that list. Neither case fails the run; the
step is simply a no-op and the run carries on.

`{ "type": "remove_from_list", "listId": "..." }` marks the contact's
membership unsubscribed, the same as an unsubscribe through the API. A
contact who was not on the list is left alone. When the list is the one the
automation is triggered on, the run stops right there with `unsubscribed`
rather than at its next step, so nothing after the step is sent.

Saving an automation checks that every list step names a list of the
organization. A run whose list has gone by the time it reaches the step fails
with `list_not_found`.

### Webhook step

`{ "type": "webhook", "url": "https://...", "secret": "..." }` POSTs a JSON
body to the URL and carries on once it answers with a 2xx status:

    {
      "id": "<runId>:<stepIndex>",
      "type": "automation.webhook",
      "createdAt": "2026-01-01T12:00:00.000Z",
      "data": {
        "automation": { "id": "...", "name": "Welcome" },
        "run": { "id": "...", "stepIndex": 2 },
        "contact": { "id": "...", "email": "ola@example.com", "firstName": "Ola",
                     "lastName": null, "status": "active", "attributes": {}, "tags": [] },
        "event": { "id": "...", "name": "order.created", "properties": { "total": 42 },
                   "occurredAt": "2026-01-01T11:59:58.000Z" }
      }
    }

`event` is the event that started the run, or `null` for a run started by a
list or segment trigger. The request carries `ravn-event:
automation.webhook` and `ravn-delivery` set to the body's `id`. The URL must be
https and, like a webhook endpoint's, must not be a literal loopback, private
or link-local address unless `RAVN_ALLOW_PRIVATE_WEBHOOK_URLS=true`.
Redirects are not followed; a 3xx counts as a failure.

`secret` is optional, at least 16 characters. When it is set, the request is
signed with a `ravn-signature` header in the same format as webhook endpoint
deliveries, so the verification code in `webhooks.md` works unchanged. The
secret is never returned by the API: `GET /automations/{id}` shows a webhook
step as `{ "type": "webhook", "url": "...", "signed": true }`.

Each request times out after 10 seconds. A timeout, a network error or a
non-2xx status is retried by the `automation.step` job's own retries, with
backoff, up to four attempts in total. If the last attempt fails too, the run
fails with `webhook_failed: <reason>` and the steps after it do not run: a
step later in the automation may depend on the receiver having seen the
contact, so carrying on silently would be worse. Delivery is at-least-once —
a retry, or a worker that crashes after the request but before recording it,
can send the same step twice — so deduplicate on `ravn-delivery`.

Each contact moving through an automation is a run. A run remembers the
steps it started with, so editing an automation only changes runs that start
afterwards. That includes a branch's filter, which is copied into the
snapshot with the rest of the steps — rewriting the filter cannot change a
run already in flight. Templates are the exception: a send step that
references a template renders the template's current version at send time, so
a fix to the template reaches runs already in progress.

A run records the steps it moved to, in order. The automation's page shows
that path as arrow-separated step numbers, so you can see which arm of a
branch a given contact took; the API returns the same thing as `path` on a
run.

Re-entry is `once` by default: a contact runs an automation at most once,
ever. With `always` the contact can run it again after the previous run
finished; two runs of the same automation never overlap for one contact.

## Execution

The worker executes runs as `automation.step` jobs. A send step creates an
ordinary message through the same engine as the API and campaigns, then
continues with the next step in the same job; list and webhook steps do the
same. A wait step schedules the next
job for the moment the wait ends. Every state change is a conditional update
on the run's current step, and every send carries an idempotency key of
`automation:<runId>:<stepIndex>`, so a job that is retried or delivered twice
cannot send twice or skip a step.

Runs stop on their own when the contact can no longer be mailed. A bounced or
complained contact stops every run with `contact_undeliverable`. A run started
by a list subscription stops with `unsubscribed` when the contact leaves that
list or opts out globally. A run started by an event keeps going for a
contact who unsubscribed from marketing: those emails are transactional, they
carry no List-Unsubscribe header, and the events API is how your application
asks for them. List-triggered emails carry the list's unsubscribe header and
footer.

Pausing an automation freezes its runs where they are; resuming re-enqueues
the ones whose wait has ended. Archiving stops every running run with
`automation_archived`; that stop is a bulk operation and raises no
`automation.run.stopped` webhook, unlike every other way a run ends. Deleting
a contact deletes its events and runs.

## Crash safety

A run is created and its first job enqueued in two steps. If the process dies
in between, or a job is lost, the five-minute `ses.sync` pass re-enqueues
every running run whose due time is more than five minutes in the past and
whose automation is active. The conditional updates and idempotency keys
above make the replay safe.
