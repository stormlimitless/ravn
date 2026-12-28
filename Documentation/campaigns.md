# Contacts and campaigns

## Contacts and lists

A contact belongs to one organization and is unique by lower-cased email. It
carries optional first and last name, a flat `attributes` object (strings,
numbers, booleans; at most 50 keys) and free-form tags. Lists group contacts;
a contact can be subscribed to many lists and unsubscribe from one without
leaving the others.

`POST /api/v1/contacts` is an upsert: attributes are merged, tags are unioned,
and the contact is subscribed to the given lists unless it unsubscribed from
that list earlier. The API can never flip an unsubscribed membership back;
only the dashboard can, on explicit request from the person.

### Double opt-in

A list with `doubleOptIn` set (on the list's page) does not take form
signups at their word. A new signup creates a `pending` membership and the
address gets a confirmation email from the organization's default sender,
which is why turning the setting on requires one. At most one confirmation
goes to a membership per 24 hours (`confirmationSentAt`), so resubmitting a
form cannot flood an inbox.

The link opens `/confirm/TOKEN`: an HMAC-signed `contactId.listId.issuedAt`
under its own HKDF label (`ravn-confirm`), valid for seven days. The page
only confirms on POST, behind a button, because link scanners fetch every URL
in a message and would otherwise confirm for the reader. Confirming makes the
membership `subscribed`, fires `list_subscribed` automations as a direct
subscription would, and makes an `inactive` contact active again (see List
cleanup).

A `pending` membership is in no audience. Someone who unsubscribed from the
list keeps their `unsubscribed` membership when they sign up again; the
confirmation email is the only way back, because a form proves nothing about
who filled it in. Unsubscribing a contact from the list or from everything
cancels a pending signup. The API, imports and automation steps are the
operator's own sources: they subscribe directly and turn a `pending`
membership of an active contact into a subscription, but never an
`unsubscribed` one.

## Import

The dashboard accepts a CSV of up to 20 MB. The file is stored under
`RAVN_DATA_DIR/imports/<id>.csv` (outside the web root), the first rows are
shown so columns can be mapped to email, names, tags and attributes, and a
`contacts.import` job streams the file through the same upsert as the API.
The file is deleted when the job finishes. Cell values are stored as text and
are never evaluated, so a cell starting with `=` is just a string.

The import skips a row, and does not touch an existing contact with that
address, when:

- the email is missing or invalid, or another mapped field fails validation;
- the address already appeared earlier in the file (the first row wins);
- it is a role address that no person reads or that exists for complaints:
  `abuse@`, `admin@`, `hostmaster@`, `mailer-daemon@`, `nobody@`,
  `noreply@`/`no-reply@`/`donotreply@`/`do-not-reply@`, `postmaster@`,
  `root@` and `webmaster@`. Departmental addresses such as `info@` or
  `sales@` are imported;
- the domain, or a parent of it, is a common throwaway inbox service
  (mailinator.com, yopmail.com, guerrillamail.com and a few dozen more);
- the domain is a known misspelling of a large provider (`gmial.com`,
  `hotmial.com`, `outlok.com`, ...); the reason names the likely intended
  domain;
- the address is on the organization's suppression list.

The lists live in `src/lib/contacts/address-quality.ts`. They are short on
purpose and catch the common cases, not every throwaway domain. No DNS or MX
lookups are made. The import page shows how many rows were skipped for each
reason and the first 100 skipped rows with their line number;
`ContactImport.errors` holds both as `{ counts, rows }` (imports from before
this change stored only the row array). A contact added by hand is never
blocked, but its page shows a warning when the address would have been
skipped as a role, throwaway or misspelled address.

## Campaign lifecycle

A campaign is a draft until it is sent or scheduled. Scheduling validates the
from address against verified identities, checks that the audience is not
empty, renders the content once with a sample contact, snapshots the template
content into the campaign row, and enqueues one `campaign.send` job with
`startAfter` set to the send time.

The worker claims the campaign (`scheduled -> sending`) and expands it page by
page: 500 contacts at a time, ordered by id, resuming from `expansionCursor`.
Each page is one transaction that reserves send slots, renders the content per
contact, creates one `Message` per contact with `campaignId`, `contactId`, an
idempotency key of `campaign:<campaignId>:<contactId>` and the List-Unsubscribe
headers, and records a `CampaignRecipient`. Jobs are enqueued only after the
transaction commits; a crash in between is covered by the stuck-message
requeue in the sync job. A crash inside a page rolls it back and the page is
redone on retry; the unique `(campaignId, contactId)` constraint and the
idempotency key make that safe.

The audience is every `active` contact with a `subscribed` membership on the
campaign's list, optionally filtered by one tag and by one segment, minus
every email on the suppression list. Contacts that hard-bounced or complained
are excluded because their status is no longer `active`.

### Narrowing by a segment

A campaign can carry a `segmentId` as well as its list. The list is still the
audience: the segment intersects it and never widens it, so a contact who
matches the segment but is not subscribed to the list is not sent to. A tag
filter, when set, applies alongside rather than instead, and suppression and
contact status still win over both. Leave the segment unset to send to
everyone on the list.

The segment is read live rather than snapshotted, so editing a segment
changes who a scheduled campaign reaches when it expands. Because of that,
and because a segment's own count ignores suppression and status, a segment's
count will generally be larger than the campaign's eligible-recipient count.
Segments are described in `segments.md`.

Cancel from `scheduled` simply marks the campaign cancelled; the job exits
when it sees the state. Cancel from `sending` or `paused` also fails every
message still `queued` with `campaign_cancelled`; messages already handed to
SES stay.

### Review before sending

Send in the dashboard opens a confirmation that lists what the pre-send
review (`src/lib/campaigns/review.ts`) found. It checks that the sender is
verified, not on a mailbox provider's domain such as gmail.com (whose DMARC
policy fails mail sent through SES), and that the domain or its parent
publishes a DMARC record, which Gmail and Yahoo require of bulk senders. It
checks the subject for length, capitals and repeated exclamation marks, that
preview text is set, that the final HTML stays under Gmail's 102 KB clipping
limit, and flags images without alt text and links that are empty, point at
a placeholder host or use plain http. An unverified sender blocks the send;
everything else is a warning the sender can override.

The organization's postal address, set under Settings (braces and angle
brackets are refused, since it is spliced into the template), is appended to every
campaign's footer unless every line of it already appears in the email, the
same way the unsubscribe footer is added when the content has no
`{{unsubscribeUrl}}`. Commercial email needs one under CAN-SPAM and similar
laws, so the review warns when none is set.

### A/B testing subject lines

A draft can test up to three subject lines. `testPercent` of the audience
(10 to 50) is the test group, split evenly between the subjects; the rest is
the holdout. Group and variant come from two parts of a hash of the campaign
and contact id rather than a random draw, so a retried or resumed page
assigns every contact the same way. The variant is stored on `CampaignRecipient.variant`.

Claiming the campaign sets `testEndsAt` to `testHours` from now and enqueues
a `campaign.send` job for that time. The first expansion pass only creates
messages for the test group and leaves the holdout alone, and the campaign
does not complete while `testWinner` is null. When the job fires, and once
the first pass is done and no test message is still queued (a slow send rate
can outlast the test window), the variant with the best open or click rate (automated events excluded, ties to
the earlier variant) becomes `testWinner`, expansion is reopened from the
start, and the second pass sends the winner to everyone without a recipient
row, which is the holdout plus anyone who joined the audience meanwhile.
Every page commit checks `testWinner` is unchanged, so a page still in
flight when the winner is picked cannot overwrite the reset cursor. Until a
winner is picked, the five-minute sync enqueues the job again for every
overdue test. A paused campaign picks its winner when it is resumed.

### Engaged contacts first

With `engagedFirst` set in the To step, expansion only creates messages for
contacts with an open or click by a person in the last 90 days and passes
over everyone else, and the campaign completes as `sent` once those are out.
Early mail that gets opened is what inbox providers read as wanted mail, so
the risky part of the list goes later, once the report shows the first
results are healthy. "Send to the rest" on the report sets `restReleasedAt`,
moves the campaign back to `sending` and reopens expansion from the start;
contacts it already reached have recipient rows and are skipped. The
campaign then completes again, and `campaign.sent` fires a second time.

### Pausing

A `sending` campaign can be paused from its report, and pauses itself when its
reputation numbers go bad: after every permanent bounce or complaint on one of
its messages, the hard-bounce rate is checked once 100 messages have been
sent and the complaint rate once 1,250 have. Above 2.5% bounces or 0.08%
complaints the campaign moves to `paused` with the reason in `pausedReason`
and a `campaign.paused` webhook fires. The limits sit under the 5% and 0.1%
at which SES puts an account under review; they are `HEALTH_LIMITS` in
`src/lib/campaigns/pause.ts`.

Pausing changes nothing but the state. Expansion stops at the next page
boundary, the `email.send` handler leaves a paused campaign's messages
`queued` instead of sending them, and the stuck-message sweep skips them.
Resuming gives the queued messages fresh send slots in one statement, flips
the state back to `sending`, enqueues a job per queued message, and enqueues
`campaign.send` so expansion carries on where it stopped. A message whose
original job had not fired yet ends up with two; `email.send` claims a
message before sending, so the second does nothing. Resuming also sets
`healthSince`, and from then on the bounce and complaint rates count only
mail sent after it, so the numbers that paused the campaign cannot pause it
again straight away.

The campaign becomes `sent` when expansion is done and no message is left in
`queued` or `sending`. The five-minute `ses.sync` job performs that check.

Archiving a `draft`, `sent` or `cancelled` campaign sets `archivedAt` and hides
it from the default campaigns list without touching its state or history; a
`scheduled` or `sending` campaign must be cancelled first. Deleting a campaign
removes the row (and its `CampaignRecipient`s) outright and is restricted to
`draft` and `cancelled`, so a campaign that actually sent mail can never lose
its record.

## Templates

A template is a slug, a name and a list of immutable versions; the newest is current.
Every save creates a version, and **Restore** on an older one saves a copy of it as the
newest, so history only grows.

A template can be edited two ways:

- **Builder**: the same drag-and-drop editor campaigns use, at
  `/templates/<slug>/design`. It does not autosave; **Save** writes a version.
  The version stores the builder document (`TemplateVersion.design`) next to the html,
  which is rendered on the server from that document.
- **HTML code**: a code editor with `{{` completion for the merge tags in the sample data.
  Saving edited html stores no design. Opening such a template in the builder reads the
  html back into blocks where it can and keeps the rest as Code blocks.

Starting a campaign from a template, or using **Change template** in the builder, opens the
template's stored blocks when it has them. **Save as a template** from a campaign keeps the
campaign's blocks too.

## Public archive

With **Public newsletter archive** on in Settings, every sent campaign is published at
`/archive/<org-slug>`, newest first, with an RSS feed at `/archive/<org-slug>/feed.xml`.
**Hide from archive** on a campaign's report takes a single campaign out.

The page shows the html snapshot that was sent, with the postal address footer and, for an
A/B test, the winning subject. Merge tags render for an anonymous reader, so
`{{contact.firstName}}` comes out empty and `{{unsubscribeUrl}}` is `#`. The email itself is
served from `/archive/<org-slug>/<id>/email` with a `sandbox` Content-Security-Policy and
embedded in a sandboxed frame, so its markup gets an opaque origin and cannot run scripts.

## Pacing

Campaign sends must not exceed the SES account send rate, and transactional
sends must never wait behind a campaign. Each organization has a
`sendSlotCursor`: the next free send time. Reserving N slots advances the
cursor by `N / rate` seconds in a single `UPDATE ... RETURNING`, so concurrent
campaigns share the budget. Message `i` of a page is enqueued with
`startAfter = start + i / rate`. The rate is 80% of the SES maximum send rate
for production accounts and 1 per second in the sandbox or before the first
account sync. Transactional sends bypass the cursor entirely.

Messages with a slot in the future are `queued` on purpose, so the stuck-message
requeue ignores them until the slot has passed.

## Unsubscribe

Every campaign message carries

    List-Unsubscribe: <https://PUBLIC_URL/u/TOKEN>, <mailto:unsubscribe@FROM_DOMAIN?subject=TOKEN>
    List-Unsubscribe-Post: List-Unsubscribe=One-Click

and, when the template does not use `{{unsubscribeUrl}}`, a short footer with
the link. The token is `base64url(contactId.listId.campaignId.hmac)` where the
HMAC key is derived from `RAVN_ENCRYPTION_KEY` with HKDF (`ravn-unsubscribe`).
Nothing is stored; verification recomputes the HMAC with a constant-time
compare. `GET /u/TOKEN` shows the list name and two buttons, `POST /u/TOKEN`
with `scope=list` (also what one-click POSTs resolve to) unsubscribes from the
list and `scope=all` unsubscribes the contact from every list they are still
subscribed to and sets the contact to `unsubscribed`, so the contact drops out
of every future audience and cannot be re-added to a list through the API.
Both are idempotent and record an `unsubscribe` event on the originating
message. The mailto address is not read by ravn in this version; it exists
for clients that require it.

## View in browser

Every campaign email can link to `{{webVersionUrl}}`: a signed link to the copy that recipient
was sent, with their subject variant and merge tags, at `/w/<token>`. It works whether or not
the public archive is on, and is served with the same sandbox policy as the archive. The
builder's **Header** section starts with this link. Previews and test sends render it as `#`.

## Opens, clicks and link scanners

Corporate security gateways fetch every link in a message as it arrives,
which SES reports as clicks. An open or click is stored with
`automated = true` when its user agent belongs to a scanner or an HTTP
library. A click is also automated when it carries Office's link-prefetch
user agent or came less than ten seconds after delivery (after the send, when
the delivery event has not arrived yet). Opens get no time window: Apple Mail
Privacy Protection loads images on delivery on the reader's behalf, and
Outlook desktop opens look like Office's prefetch, so neither is discounted. Automated events stay on the
message's timeline and in webhooks, but campaign open and click counts and the
`opened` and `clicked` segment conditions ignore them.

## List cleanup

With `sunsetAfter` set under Settings (off by default), an hourly
`contacts.cleanup` job looks for active contacts on at least one list whose
last `sunsetAfter` campaign emails all went out, the newest at least three
days ago, without a single open or click from a person. Each gets one
check-in email from the default sender with a "Keep me subscribed" link to
`/stay/TOKEN` (signed under `ravn-stay`, acting only on POST), and
`checkInSentAt` is set. The check-in is bulk mail like a campaign, so it
carries an unsubscribe link, the List-Unsubscribe headers and the postal
address. Without a default sender no check-ins go out.

Seven days after the check-in, a contact whose check-in SES accepted and who
has not answered becomes `inactive`, which keeps them out of every audience
the way `unsubscribed` does, without unsubscribing them. A check-in that
never went out retires nobody: `checkInSentAt` is cleared and the next run
tries again. Any open or click by a person, answering the check-in, or
confirming a double opt-in signup clears `checkInSentAt` and makes an
`inactive` contact active again. A form submission on its own does not,
since anyone can type in an address. A hard bounce or complaint still moves
an `inactive` contact to `bounced` or `complained`.

## Bounces and complaints

When a permanent bounce or a complaint arrives for a message that has a
`contactId`, the contact's status becomes `bounced` or `complained` in the same
transaction that writes the suppression. A contact that already unsubscribed
keeps that status. Either way the contact drops out of every future audience.

## Report by inbox provider

The campaign report breaks its results down by the recipient's mailbox
provider, which is where deliverability problems usually show first: a
campaign that lands well at Gmail can still bounce or draw complaints at
Outlook. Messages are grouped in SQL by the domain of their first `to`
address and the domains are mapped to providers in
`src/lib/campaigns/inbox-providers.ts`:

| Provider | Domains |
| --- | --- |
| Gmail | gmail.com, googlemail.com |
| Outlook | outlook.\*, hotmail.\*, live.\*, msn.com |
| Yahoo | yahoo.\*, ymail.com, rocketmail.com |
| iCloud | icloud.com, me.com, mac.com |
| Proton | proton.me, pm.me, protonmail.com, protonmail.ch |
| Other | everything else |

`.*` means the name followed by a country or generic suffix only, such as
hotmail.co.uk or yahoo.com.br. Only consumer domains are recognised: a
company domain hosted on Google Workspace or Microsoft 365 counts as Other,
since telling those apart would need an MX lookup per domain. Each row shows
messages sent and the delivered, opened, clicked, bounced and complaint rates,
all relative to sent, as in the totals above it. Providers with nothing sent
are left out, and the table is hidden until the first message is sent.

## Links clicked

The campaign report lists each link with the number of people who clicked it and the total
clicks, read from the `link` of SES click events. Clicks flagged as automated (link scanners)
are left out. Unsubscribe (`/u/…`) and view-in-browser (`/w/…`) links differ per recipient, so
each is counted as one row.
