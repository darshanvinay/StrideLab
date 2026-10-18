# Security policy

## Reporting a vulnerability

Please report security issues privately through the repository’s **Security → Report a vulnerability** flow. Do not open a public issue for an unpatched vulnerability and do not include credentials, database URLs, or user data in a report.

Include the affected route or component, reproduction steps, impact, and any suggested mitigation. A maintainer will acknowledge the report and coordinate disclosure after a fix is available.

## Secrets

PantryPath needs only the server-side `DATABASE_URL`. Never expose it through a `NEXT_PUBLIC_*` variable or commit it to Git. Run `npm run hooks:install` after cloning so the repository’s pre-commit secret check is active.
