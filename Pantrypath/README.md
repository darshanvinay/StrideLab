# PantryPath

**A little less waste. A little more dinner.**

[![CI](https://github.com/darshanvinay/pantrypath/actions/workflows/ci.yml/badge.svg)](https://github.com/darshanvinay/pantrypath/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-31573c.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-111827.svg)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)

PantryPath is an adaptive recipe finder for people who want dinner ideas from ingredients they already have. Instead of presenting a giant pantry checklist, it asks a few useful questions, narrows the catalog after every answer, and ranks recipes by how ready they are to cook.

![PantryPath cuisine selection](docs/ux-audit/screenshots/fridge-desktop-cuisine-light.png)

<p align="center">
  <img src="docs/ux-audit/screenshots/fridge-desktop-question-light.png" alt="PantryPath asking one adaptive ingredient question" width="48%" />
  <img src="docs/ux-audit/screenshots/recheck-fridge-desktop-light.png" alt="PantryPath recipe results in light mode" width="48%" />
</p>

## Features

- Guided six-step flow: cuisine, proteins, grains and starches, vegetables, adaptive questions, and results
- Canonical ingredient names and aliases that keep pantry selections aligned with imported recipes
- Live candidate, ready-now, and near-match counts with a bounded recipe preview
- Binary-entropy questions that avoid staples and already answered ingredients
- Light, Hearty, Spicy, Quick, and Low-effort ranking preferences
- Strict pantry mode for excluding recipes that require unselected main ingredients
- Responsive result pagination with no more than 20 recipe rows returned to the browser
- Recipe details with source images, required ingredients, pantry status, and database-backed instructions
- Persistent light and dark themes, responsive controls, dialog focus management, and visible focus styles
- Keyboard shortcuts: **Y** yes, **N** no, **S** skip, and **Z** or **Backspace** undo

## How it works

Ingredient aliases are normalized during import and again at the API boundary. Confirmed negative answers eliminate recipes that require that ingredient. PostgreSQL calculates candidate counts, ingredient frequency, question entropy, missing ingredients, and bounded result pages, so the full catalog never enters browser or server memory.

Results prioritize pantry fit with this score:

```text
0.70 × completeness
+ 0.30 × min(log(1 + confirmed ingredients used) / log(9), 1)
− 0.35 when a recipe ignores a nonempty pantry selection
```

Completeness is the share of required ingredients covered by confirmed pantry items or assumed staples. Missing count and mood fit break later ties. The next question maximizes binary entropy among viable recipes; equal-entropy questions prefer an ingredient whose **No** answer removes more candidate weight.

```mermaid
flowchart LR
  A[Cuisine] --> B[Proteins]
  B --> C[Grains and starches]
  C --> D[Vegetables]
  D --> E[Adaptive Yes / No / Skip]
  E -->|negative answers| F[(PostgreSQL candidates)]
  F -->|entropy and bounded ranking| E
  E --> G[Recipe results]
  G --> H[Recipe details on demand]
```

## Tech stack

- Next.js 16 App Router, React 19, and TypeScript
- Tailwind CSS 4 with application-level design tokens
- Supabase-hosted PostgreSQL through the lightweight `pg` client
- Next.js Route Handlers for discovery and recipe details
- Vitest and Testing Library for unit and component tests
- Playwright scripts for the cross-device UX audit
- Python standard-library data cleaning and catalog generation

## Getting started

### Prerequisites

- Node.js 20.19 or newer
- npm 10 or newer
- Python 3.10 or newer for catalog tooling
- A Supabase PostgreSQL project for live discovery

```sh
git clone https://github.com/darshanvinay/pantrypath.git
cd pantrypath
npm install
npm run hooks:install
cp .env.example .env.local
```

Set `DATABASE_URL` in `.env.local`, apply the migrations in `supabase/migrations/` in filename order, and import the checked-in catalog:

```sh
npm run import:recipes -- --dry-run
set -a; source .env.local; set +a
npm run import:recipes
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). See [docs/database.md](docs/database.md) for the Supabase connection and migration walkthrough.

For a production run:

```sh
npm run build
npm start
```

## Environment variables

| Name           | Required | Visibility  | Description                                                                         |
| -------------- | -------- | ----------- | ----------------------------------------------------------------------------------- |
| `DATABASE_URL` | Yes      | Server only | Supabase transaction-pooler PostgreSQL URI used by Route Handlers and the importer. |

PantryPath does not use any `NEXT_PUBLIC_*` environment variable. Never expose `DATABASE_URL` to a client component.

## Project structure

```text
app/                    App Router pages and API Route Handlers
components/             Guided discovery, results, recipe dialog, and theme UI
data/                   Generated 10,000-recipe import snapshot and metadata
docs/database.md        Supabase setup and import guide
docs/ux-audit/          Audit reports, reproduction scripts, and screenshots
lib/                    Pure rules plus bounded server-side catalog queries
scripts/                Catalog cleaners, importer, simulator, and safety tools
supabase/migrations/    Version-controlled PostgreSQL schema migrations
```

## Scripts

| Command                                 | Purpose                                                         |
| --------------------------------------- | --------------------------------------------------------------- |
| `npm run dev`                           | Start the Next.js development server.                           |
| `npm run build`                         | Create the production build with webpack.                       |
| `npm start`                             | Serve the production build.                                     |
| `npm test`                              | Run the Vitest unit and component suite once.                   |
| `npm run typecheck`                     | Check TypeScript without emitting files.                        |
| `npm run lint`                          | Run the Next.js ESLint rules.                                   |
| `npm run format`                        | Format supported source files with Prettier.                    |
| `npm run format:check`                  | Verify formatting without writing files.                        |
| `npm run check`                         | Run the secret scan, formatting check, lint, types, and Vitest. |
| `npm run hooks:install`                 | Activate the repository’s staged-secret pre-commit hook.        |
| `npm run build:catalog -- <csv>`        | Generate the deployable catalog from the source CSV.            |
| `npm run import:recipes -- [--dry-run]` | Validate or import generated data into PostgreSQL.              |
| `npm run report:ingredients`            | Rebuild the ingredient alias-gap report.                        |
| `npm run simulate`                      | Compare adaptive and random question strategies.                |

## Recipe data

The deployable snapshot contains 10,000 deterministic, image-backed recipes generated from the [untitledwebsite123/food-recipes Hugging Face mirror](https://huggingface.co/datasets/untitledwebsite123/food-recipes). That mirror contains the 522,517-recipe [Food.com Recipes and Reviews dataset on Kaggle](https://www.kaggle.com/datasets/irkaal/foodcom-recipes-and-reviews), which declares the dataset **CC0: Public Domain**. Recipe text and image URLs originated from Food.com; the images remain hosted by that third party and may have separate source-site rights or availability constraints. PantryPath does not bundle the image files.

The repository’s MIT license covers PantryPath source code and does not relicense third-party data or images. The raw ~700 MB CSV is intentionally excluded from Git.

To regenerate the snapshot:

```sh
curl -L -o /tmp/food-recipes.csv \
  'https://huggingface.co/datasets/untitledwebsite123/food-recipes/resolve/main/recipes.csv?download=true'
npm run build:catalog -- /tmp/food-recipes.csv
npm run report:ingredients
npm run import:recipes -- --dry-run
```

Review [scripts/README.md](scripts/README.md) before replacing the snapshot. Edit `scripts/synonyms.json` for source aliases, then rerun `npm run report:ingredients` to inspect unresolved or suspicious pairs.

## Testing

The default suite covers pure recipe logic, SQL contracts, canonical ingredients, accessibility contrast, Route Handler validation, and the database-backed UI with mocked network responses:

```sh
npm run check
python3 -m unittest discover -s scripts/tests -v
npm run build
```

The Playwright UX matrix expects a running database-backed app and Chrome at the path currently configured in `docs/ux-audit/scripts/recheck-matrix.mjs`:

```sh
npm run dev
PANTRYPATH_BASE=http://localhost:3000 node docs/ux-audit/scripts/recheck-matrix.mjs
```

## Accessibility and UX

PantryPath uses semantic buttons and pressed states, keyboard shortcuts, a skip link, responsive 44 px targets, focus-visible styles, an inert background and focus trap for recipe dialogs, reduced-motion handling, and tested color contrast in both themes.

The [original UX audit](docs/ux-audit/UX_AUDIT.md) and [36-case recheck](docs/ux-audit/UX_AUDIT_RECHECK.md) document the tested personas, viewports, themes, known limits, and evidence.

## Roadmap

- Profile production Supabase cold starts and region latency.
- Preserve original ingredient quantities in the next raw-source import revision.
- Make the historical Playwright audit runner browser-path independent.
- Continue reviewing canonical aliases as the catalog changes.

## Contributing, security, and license

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Report vulnerabilities using [SECURITY.md](SECURITY.md), never through a public issue.

PantryPath source code is available under the [MIT License](LICENSE). Dataset and image provenance are described above.
