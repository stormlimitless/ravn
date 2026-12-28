# The REST API

Every endpoint lives under `/api/v1` and authenticates with an API key as a
bearer token:

    Authorization: Bearer ravn_live_...

Create a key from Settings in the dashboard. The full token is shown once,
at creation; only its prefix is kept for display afterwards.

## Scopes

A key is created with one or more of three scopes: `read` for every GET
endpoint, `send` for the two email-sending endpoints, and `write` for
everything else that creates or changes data (templates, contacts, lists,
suppressions, events). A request whose key lacks the scope the endpoint
requires gets back 403 with code `forbidden`.

A key created before scopes existed has an empty scopes array, and an empty
array is treated as every scope rather than none. This is deliberate: scopes
were added after keys already existed in running installations, and
reinterpreting an empty array as no access would have silently cut off every
integration built against an older key the moment the upgrade landed. A
dashboard-created key today is never given an empty array; only a key that
predates scopes can have one.

## Errors

An error response is always

    { "error": { "code": "...", "message": "...", "details": [...] } }

`details` is only present on some errors, typically validation failures,
where it lists `{ "path": "...", "message": "..." }` per invalid field.
Status codes actually returned across the API: 400 `validation_error` for a
malformed body or query parameter, 401 `unauthorized` for a missing or
invalid key, 403 `forbidden` for a key missing the required scope, 404
`not_found` (including `template_not_found` when a send names a template
that does not exist), 409 for a conflict (`slug_taken`, `version_conflict`,
`previously_unsubscribed`), 422 for a request that is well-formed but cannot
be carried out (`recipient_suppressed`, `no_sending_identity`,
`invalid_from`, `template_render_error`, `list_not_found`), 429
`rate_limited`, and 500 `internal_error`.

## Pagination

Every list endpoint takes `limit` (default 50, maximum 100) and `cursor`,
and returns `{ "data": [...], "nextCursor": "..." }`. Pass the previous
response's `nextCursor` as the next request's `cursor` to get the next page;
`nextCursor` is `null` on the last page. A cursor from another organization,
or one that no longer exists, quietly returns an empty page rather than an
error.

## Rate limiting

Each API key is rate limited independently, `RAVN_RATE_LIMIT_PER_MINUTE`
requests per minute (600 by default) over a sliding one-minute window. A
request over the limit gets back 429 with a `retry-after` header giving the
number of seconds until the current window ends.

## Idempotency keys

`POST /emails` and `POST /events` (and their `/batch` forms) accept an
`idempotencyKey` string. Sending the same key again returns the original
message or event instead of creating a second one, so a caller that retries
a timed-out request cannot double-send. The key is scoped to your
organization and has no expiry.

## OpenAPI

`GET /api/v1/openapi.json` returns an OpenAPI 3.1 document for every
endpoint below, with request and response schemas. It needs no API key. Each
operation names the scope it needs in `x-scope`. The request schemas are
generated from the same definitions the endpoints validate with.

## MCP

`POST /api/mcp` is a Model Context Protocol server (Streamable HTTP,
stateless) that exposes every endpoint below as a tool named after its
`operationId` in the OpenAPI document: `send_email`, `list_contacts`,
`render_template` and so on. It authenticates with the same bearer API key.
A tool call runs the endpoint's own handler, so it needs the same scope,
counts against the same rate limit, and fails with the same error, returned
as an MCP tool error whose text is the REST error body. The sending tools
say in their description that sending cannot be undone, so an agent asks
before it sends.

To connect Claude Code:

    claude mcp add --transport http ravn https://ravn.example.com/api/mcp \
      --header "Authorization: Bearer ravn_live_..."

A key with only the `read` scope is a safe way to let an agent look around
without being able to send or change anything.

## Endpoints

Each row ends with the scope the key needs.

### Email

    POST   /emails                  send one email (template or raw html)     send
    POST   /emails/batch            send up to 100, one result per input      send
    GET    /emails                  list, filter by state, recipient, tag,    read
                                     campaign, date; cursor pagination
    GET    /emails/{id}             message with its event timeline          read

`POST /emails` takes `to` (string or array), optional `cc`, `bcc`, `from`,
`fromName`, `replyTo`, either `template` + `data` or `subject` + `html` (+
optional `text`), optional `metadata`, up to 10 `tags`, and
`idempotencyKey`. At most 50 recipients across `to`, `cc` and `bcc`. Returns
202 with `{ id, state }`, or 200 if `idempotencyKey` matched an existing
message.

An optional `event` (`name`, optional `properties`, same rules as
`POST /events`) records that event on every `to` recipient in the same call,
creating the contact when missing, so a transactional send also shows on the
contact and can trigger automations. It needs no `write` scope. The event is
recorded once per message: an idempotent replay does not record it again, and
a failure to record it does not fail the send.

### Templates

    GET    /templates               list                                      read
    POST   /templates               create                                    write
    GET    /templates/{slug}        read                                      read
    PUT    /templates/{slug}        update (creates a new version)            write
    DELETE /templates/{slug}        delete, with every version                write
    POST   /templates/{slug}/render preview with data, returns warnings       read

A template body is `name`, `subject`, `html`, optional `text` and
`sampleData`; creation also takes `slug` (lowercase letters, digits and
hyphens). `PUT` always creates a new version rather than editing in place;
concurrent updates return 409 `version_conflict`.

### Suppressions

    GET    /suppressions            list, optional `search`; cursor page      read
    POST   /suppressions            add: `email`, optional `reason`           write
    DELETE /suppressions/{email}    remove                                    write

`reason` is `manual` (default), `hardBounce` or `complaint`.

### Identities

    GET    /identities               sending domains and addresses, status   read

### Contacts

    POST   /contacts                 upsert by email (attributes, tags,      write
                                      lists)
    GET    /contacts                 list, filter by email, tag, list,       read
                                      status
    GET    /contacts/{id}            contact with lists, recent events       read
                                      and runs
    DELETE /contacts/{id}            delete (also its events and runs)       write
    POST   /contacts/{id}/unsubscribe from one list or from everything       write

`POST /contacts` merges `attributes` (at most 50 keys), unions `tags`, and
subscribes the contact to any lists given unless it had already
unsubscribed from that list; the API can never flip an unsubscribed
membership back. Returns 201 if the contact was created, 200 if it already
existed.

### Lists

    GET    /lists                    lists with subscriber counts            read
    POST   /lists                    create: `name`, optional `slug`,        write
                                      `description`
    POST   /lists/{slug}/contacts    subscribe an email (creates it)         write
    DELETE /lists/{slug}/contacts/{contactId}  unsubscribe                   write

`POST /lists/{slug}/contacts` returns 409 `previously_unsubscribed` if the
email had unsubscribed from that list before. A list carries `doubleOptIn`
and, next to `subscribed` and `unsubscribed`, a `pending` count of form
signups waiting for confirmation. The API subscribes directly whatever
`doubleOptIn` says, and turns a pending signup into a subscription.

### Segments

    GET    /segments                list; cursor page                         read
    POST   /segments                create: `name`, `filter`                  write
    GET    /segments/{id}           one segment with its filter               read
    PUT    /segments/{id}           replace `name` and `filter`               write
    DELETE /segments/{id}           remove; 409 `segment_in_use`              write
    GET    /segments/{id}/contacts  matching contacts; cursor page            read
    GET    /segments/{id}/members   stored membership; cursor page            read
    GET    /segments/{id}/history   size snapshots, newest first              read

The slug is derived from the name unless you pass one. An invalid filter is a
400 `validation_error`, a duplicate slug a 409 `slug_taken`, deleting a
segment a draft, scheduled, sending or paused campaign still uses a 409
`segment_in_use`, and deleting one an automation is triggered on a 409
`segment_is_trigger`. `segments.md` describes the filter grammar.

A segment carries `tracked`, `memberCount` and `lastSweptAt`. `memberCount`
is `null` for an untracked segment, which stores no membership at all; for a
tracked one it is the size of the stored set as of `lastSweptAt`.

`/contacts` and `/members` answer different questions. `/contacts` evaluates
the filter now and returns whoever matches. `/members` returns the stored set
a tracked segment's sweep maintains, each row carrying `enteredAt`; for an
untracked segment it is always empty. `/history` returns snapshots as `at`,
`size`, `entered` and `exited`; tracking must be on for there to be any.
Tracking is turned on from the dashboard or by activating an automation
triggered on the segment, not through this API.

### Campaigns

    GET    /campaigns                campaigns with delivery, open, click    read
                                      and bounce stats; cursor pagination
    GET    /campaigns/{id}           one campaign                           read

Campaigns are read-only through the API; creating and scheduling a campaign
is a dashboard action. A campaign carries `segmentId`, which is the segment
narrowing its audience, or null. `pausedReason` says why a `paused` campaign
stopped. `abTest` is null unless the campaign tests subject lines, in which
case it holds the `subjects` (index 0 is the campaign subject), the test
`percent`, the winning `metric`, `hours`, `endsAt` once sending started, and
`winner`, the index of the subject that won, once decided. `engagedFirst`
says the campaign went to recently engaged contacts only, until
`restReleasedAt` sent it to the rest.

### Events

    POST   /events                   record an event for a contact           write
                                      (created when missing)
    POST   /events/batch             record up to 100, one result per input write
    GET    /events                   list, filter by email, name, date;      read
                                      cursor pagination

`POST /events` takes `email`, `name` (lowercase letters, digits, dots and
underscores, starting with a letter, up to 64 characters), optional
`properties` (a JSON object of at most 16 KB), optional `occurredAt`, and
`idempotencyKey`. Returns 201 if the event was newly recorded, 200 on an
idempotent replay.

### Automations

    GET    /automations              automations with run counts             read
    GET    /automations/{id}         one automation with its steps          read
    GET    /automations/{id}/runs    runs, filter by state; cursor page      read

Automations are read-only through the API; creating and activating one is a
dashboard action. Steps are returned in the shapes `automations.md`
describes, except that a webhook step's signing secret is replaced by
`signed: true` or `false`.

### Webhooks

    GET    /webhooks                  endpoints; cursor pagination           read
    GET    /webhooks/{id}             one endpoint                          read
    GET    /webhooks/{id}/deliveries  an endpoint's deliveries, filter by    read
                                      state; cursor pagination

Webhook endpoints never carry their secret in an API response. Creating,
editing, rotating and deleting an endpoint is a dashboard action; see
`webhooks.md` for the payload, signature and retry behavior.
