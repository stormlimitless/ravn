# ravn

Self-hosted email platform on Amazon SES.

Send transactional email from your application with one HTTP call, keep
templates in one place, and see per message what SES did with it: delivered,
bounced, complained, opened, clicked. Hard bounces and complaints go on a
suppression list automatically so you stop sending to them. Import contacts,
keep them in lists, and send paced campaigns with one-click unsubscribe from
the same engine. Save a segment — a filter over attributes, tags, lists,
events and engagement — to narrow a campaign to part of a list, and track its
membership to chart how it moves. Record events from your application and let
automations send timed sequences from them, from list sign-ups, or from a
contact entering or leaving a segment, branching on the same filters so one
automation can send two different things. Add a webhook endpoint and your application can be told
what happened instead of polling the API.

Campaigns guard your sender reputation. A review before sending checks the
subject, preview text, size against Gmail's clipping limit, links, the
postal address and the sender's DMARC record. A campaign pauses itself when
hard bounces or complaints climb, can go to recently engaged contacts first,
and can A/B test subject lines before sending the winner to everyone else.
Opens and clicks from link scanners are left out of the numbers, imports
skip role, disposable and misspelled addresses, form signups can require
confirmation by email, and contacts who stopped reading are asked once
before they stop getting campaigns.

## Quick start

    cp .env.example .env      # set RAVN_ENCRYPTION_KEY, PUBLIC_URL
    docker compose up -d --build

Open http://localhost:3000, create your account, add AWS credentials under
Settings, verify a domain under Amazon SES, create an API key, and send:

    curl -X POST http://localhost:3000/api/v1/emails \
      -H "Authorization: Bearer ravn_live_..." \
      -H "Content-Type: application/json" \
      -d '{"to":"customer@example.com","template":"order-confirmation","data":{"orderNumber":"ORD-12345"}}'

## API

All endpoints live under `/api/v1` and take the API key as a bearer token.

    POST   /emails                  send one email (template or raw html)
    POST   /emails/batch            send up to 100
    GET    /emails                  list, filter by state, recipient, tag, campaign, date
    GET    /emails/{id}             message with its event timeline
    GET    /templates               list templates
    POST   /templates               create
    GET    /templates/{slug}        read
    PUT    /templates/{slug}        update (creates a new version)
    DELETE /templates/{slug}        delete, with every version
    POST   /templates/{slug}/render preview with data, returns warnings
    GET    /suppressions            list
    POST   /suppressions            add
    DELETE /suppressions/{email}    remove
    GET    /identities              verified domains and addresses
    POST   /contacts                upsert a contact by email (attributes, tags, lists)
    GET    /contacts                list, filter by email, tag, list, status
    GET    /contacts/{id}           contact with list memberships
    DELETE /contacts/{id}           delete
    POST   /contacts/{id}/unsubscribe  from one list or from everything
    GET    /lists                   lists with subscriber counts
    POST   /lists                   create
    POST   /lists/{slug}/contacts   subscribe an email (creates the contact)
    DELETE /lists/{slug}/contacts/{contactId}  unsubscribe
    GET    /segments                saved filters over your contacts
    POST   /segments                create
    GET    /segments/{id}           one segment with its filter
    PUT    /segments/{id}           replace its name and filter
    DELETE /segments/{id}           delete
    GET    /segments/{id}/contacts  contacts matching the filter now
    GET    /segments/{id}/members   stored membership, for a tracked segment
    GET    /segments/{id}/history   a tracked segment's size over time
    GET    /campaigns               campaigns with delivery, open, click and bounce stats
    GET    /campaigns/{id}          one campaign
    POST   /events                  record an event for a contact (created when missing)
    POST   /events/batch            record up to 100
    GET    /events                  list, filter by email, name, date
    GET    /automations             automations with run counts
    GET    /automations/{id}        one automation with its steps
    GET    /automations/{id}/runs   runs, filter by state
    GET    /webhooks                webhook endpoints
    GET    /webhooks/{id}           one webhook endpoint
    GET    /webhooks/{id}/deliveries  an endpoint's deliveries, filter by state

Errors are `{ "error": { "code": "...", "message": "..." } }`.

The OpenAPI 3.1 document is served at `/api/v1/openapi.json`, and every
endpoint is also an MCP tool at `/api/mcp`, with the same key, scopes and
errors; see `Documentation/api.md`.

## Documentation

`Documentation/` has the full REST reference in `api.md`, the webhook guide,
signing included, in `webhooks.md`, and the segment filter grammar in
`segments.md`, plus architecture, local development, deployment and the
Amazon SES setup guide.

## License

MIT
