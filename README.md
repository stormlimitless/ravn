# ravn

Self-hosted email platform on Amazon SES.

Send transactional email from your application with one HTTP call, keep
templates in one place, and see per message what SES did with it: delivered,
bounced, complained, opened, clicked. Hard bounces and complaints go on a
suppression list automatically so you stop sending to them. Marketing
campaigns and automations are planned on top of the same engine.

## Quick start

    cp .env.example .env      # set RAVN_ENCRYPTION_KEY, SESSION_SECRET, PUBLIC_URL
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
    GET    /emails                  list, filter by state, recipient, tag, date
    GET    /emails/{id}             message with its event timeline
    GET    /templates               list templates
    POST   /templates               create
    GET    /templates/{slug}        read
    PUT    /templates/{slug}        update (creates a new version)
    POST   /templates/{slug}/render preview with data, returns warnings
    GET    /suppressions            list
    POST   /suppressions            add
    DELETE /suppressions/{email}    remove
    GET    /identities              verified domains and addresses

Errors are `{ "error": { "code": "...", "message": "..." } }`.

## Documentation

See `Documentation/` for architecture, local development, deployment and the
Amazon SES setup guide.

## License

MIT
