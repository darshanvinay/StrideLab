# Contributing to PantryPath

Thanks for helping improve PantryPath.

## Local setup

1. Install Node.js 20.19 or newer and Python 3.10 or newer.
2. Run `npm install`.
3. Run `npm run hooks:install` to enable the staged secret check.
4. Copy `.env.example` to `.env.local` and set the server-only `DATABASE_URL`.
5. Follow [docs/database.md](docs/database.md) to apply migrations and import the catalog.
6. Start the app with `npm run dev`.

## Changes

- Branch from `main` using `feat/<name>`, `fix/<name>`, `docs/<name>`, or `chore/<name>`.
- Keep core recipe logic pure and framework-free in `lib/`.
- Use Conventional Commit subjects such as `feat: add pantry filter` or `fix: preserve skipped answers`.
- Never commit `.env` files, credentials, raw source datasets, or generated build output.
- Run `npm run check`, `python3 -m unittest discover -s scripts/tests -v`, and `npm run build` before opening a pull request.

Pull requests should describe the user-visible result, include relevant validation, and keep unrelated changes separate.
