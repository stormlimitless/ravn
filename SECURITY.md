# Security

## Reporting a vulnerability

Report it privately through GitHub: open the repository's **Security** tab and
choose **Report a vulnerability**. Please do not open a public issue for it.

Include what you found, how to reproduce it and which version or commit you
tested.

## Supported versions

Fixes go into the latest release. Older releases are not patched.

## Running it safely

Ravn stores AWS credentials (encrypted with `RAVN_ENCRYPTION_KEY`), API keys
and your contacts' email addresses. When you host it:

- Keep `RAVN_ENCRYPTION_KEY` out of version control and back it up.
- Put the app behind HTTPS.
- Change the default Postgres password in `docker-compose.yml`, and do not
  publish the database port.
- Set `ALLOW_SIGNUP=false` once your organization exists.

`Documentation/deployment.md` has the details.
