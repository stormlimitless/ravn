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

An automation is a trigger followed by ordered steps. The trigger is either
an event by name, such as `order.created`, or a contact becoming subscribed
to a list, whether through the API, an import, `POST /lists/{slug}/contacts`
or the dashboard.

Steps are either a wait (60 seconds to 90 days) or an email (a template or
inline HTML, with the subject on the step), up to 50 steps per automation.
Activation checks every send step the way campaign scheduling does: the from
address must belong to a verified identity, the template must exist, and the
content must render with a sample contact.

Each contact moving through an automation is a run. A run remembers the
steps it started with, so editing an automation only changes runs that start
afterwards. Templates are the exception: a send step that references a
template renders the template's current version at send time, so a fix to
the template reaches runs already in progress.

Re-entry is `once` by default: a contact runs an automation at most once,
ever. With `always` the contact can run it again after the previous run
finished; two runs of the same automation never overlap for one contact.

## Execution

The worker executes runs as `automation.step` jobs. A send step creates an
ordinary message through the same engine as the API and campaigns, then
continues with the next step in the same job. A wait step schedules the next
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
