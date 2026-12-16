# Contributing

Bug reports and pull requests are welcome.

## Setup

`Documentation/development.md` covers local setup, the test database and how to
send real email from your machine.

## Before you open a pull request

    npm run lint
    npm run typecheck
    npm run test
    npm run build

CI runs the same four. Integration tests need the `ravn_test` database
described in the development guide.

- Keep a pull request to one change, with tests for behavior you add or fix.
- Update `Documentation/` when an endpoint, an environment variable or a
  deployment step changes.
- Commit messages are short, in English, and say what changed.

## Security issues

Do not report vulnerabilities in a public issue. See `SECURITY.md`.
