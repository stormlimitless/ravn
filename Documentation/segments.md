# Segments

A segment is a saved filter over your contacts, not a saved list of them.
Nothing is stored about who matches: the filter is compiled to SQL and
evaluated every time it is used, so a contact who changes today is in or out
of the segment today. A segment is used in three places — its own page shows
a live count and a sample, a campaign can be narrowed by one, and an
automation can branch on the same kind of filter.

## The filter tree

A filter is a group: either `{ "all": [...] }`, which matches a contact only
when every branch matches, or `{ "any": [...] }`, which matches when at least
one does. A branch is either another group or a condition, so groups nest.

The root counts as level 1 and nesting goes at most **3** levels deep. One
filter carries at most **20** conditions in total, counted across every
group. Both caps are enforced when the filter is parsed, so an over-deep or
over-long filter is rejected rather than truncated.

An empty group is meaningful, and the two empties differ:

- `{ "all": [] }` — no conditions to fail, so **every** contact matches.
- `{ "any": [] }` — no condition to satisfy, so **no** contact matches.

## Conditions

Seven kinds, each with its own operators.

### `attribute`

`{ "kind": "attribute", "path": "plan", "op": "eq", "value": "pro" }`

Reads a value out of the contact's `attributes` JSON. `path` is one to three
dotted identifiers — `plan`, or `org.tier` for a nested value. Operators are
`eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `contains`, `exists` and `not_exists`.

`exists` and `not_exists` take no `value`; every other operator requires one.
Values compare **as text**: `eq` is an exact string match and `contains` is a
case-insensitive substring match. A stored boolean is matched against the
text `"true"` or `"false"`, and a stored number against its digits.

`ne` is a "distinct from" comparison, so a contact with no such attribute at
all counts as not equal — `plan ne pro` matches everyone who is not on the
pro plan, including contacts with no `plan` attribute.

The four numeric operators require a numeric `value`, which is checked when
the filter is parsed. On the stored side they simply do not match a value
that is not a number: a contact whose `seats` is `"many"` fails
`seats gt 5` rather than breaking the query for everyone else.

### `tag`

`{ "kind": "tag", "op": "has", "value": "vip" }`

`has` or `not_has`, against the contact's tags.

### `list`

`{ "kind": "list", "op": "subscribed", "listId": "..." }`

`subscribed` or `not_subscribed`. Only a subscribed membership counts, so a
contact who unsubscribed from the list matches `not_subscribed`.

### `status`

`{ "kind": "status", "value": ["active", "bounced"] }`

Matches when the contact's status is any of the listed values. At least one
value is required; repeats are collapsed. The values are `active`,
`unsubscribed`, `bounced` and `complained`.

### `created`

`{ "kind": "created", "op": "within_days", "days": 30 }`
`{ "kind": "created", "op": "before", "at": "2026-01-01T00:00:00.000Z" }`

`within_days` takes a day count from 1 to 3650; `before` and `after` take an
ISO timestamp.

### `event`

`{ "kind": "event", "op": "did", "name": "order.placed", "withinDays": 30, "atLeast": 2 }`

Counts the contact's events of that name. `withinDays` is a day count or
`null` for all time; `atLeast` defaults to 1 and runs to 1000. `did` matches
when the count is at least `atLeast`; `not_did` matches when it is **fewer**
than `atLeast`, so with the default `atLeast` of 1 it reads as "never did".

### `engagement`

`{ "kind": "engagement", "op": "opened", "negate": false, "withinDays": 30 }`

`opened` or `clicked`, over messages to that contact. The window applies to
when the open or click happened, not to when the message was sent. Set
`negate` to true for "did not open" and "did not click". `withinDays` is
required here.

## Two things worth knowing before you trust a number

**A count is not an audience.** A segment's count and sample ask only what
the filter asks. They do not exclude suppressed addresses, and they do not
exclude unsubscribed or bounced contacts unless a `status` condition says
so. Sending applies its own rules on top — a campaign counts only active
contacts subscribed to the list and never suppressed — so a segment's count
and a campaign's eligible-recipient count will not generally agree, and the
campaign's is the smaller one.

**A campaign reads its segment live; an automation branch does not.** A
campaign stores a reference to the segment, not a copy of the filter, so
editing a segment changes who a scheduled campaign reaches when it expands.
A branch step is the opposite: its filter is copied into the run's snapshot
when the run starts, so editing the automation cannot change a run already in
flight.

## Deleting

Deleting a segment is refused while a draft, scheduled or sending campaign
still uses it; the API answers `409 segment_in_use`. Once every campaign
using it has been sent or cancelled, deleting succeeds and those campaigns
keep their history with the segment reference cleared.

## Elsewhere

- Narrowing a campaign by a segment: `campaigns.md`.
- Branching an automation on a filter: `automations.md`.
- The six REST endpoints: `api.md`.
