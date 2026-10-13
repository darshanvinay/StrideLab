# PantryPath database setup

This milestone adds PostgreSQL storage only. The current UI still reads its
checked-in JSON catalog until the next approved migration milestone.

## 1. Create the Supabase project and database URL

Create a Supabase project, then open **Connect** in its dashboard. Copy the
**Transaction pooler** URI (port `6543`) and replace its password placeholder
with the database password chosen for the project. This pooler endpoint is the
right connection type for a Next.js deployment that can create short-lived
server instances.

Copy [`.env.example`](../.env.example) to `.env.local` and set:

```sh
DATABASE_URL='postgresql://…'
```

`DATABASE_URL` must never be named `NEXT_PUBLIC_DATABASE_URL`, committed, or
used by a client component. `.env.local` is ignored by Git. The app uses a
small server-side `pg` pool in [`lib/db.ts`](../lib/db.ts).

## 2. Apply the migration

In Supabase **SQL Editor**, paste and run
[`supabase/migrations/20261012190500_create_recipe_catalog.sql`](../supabase/migrations/20261012190500_create_recipe_catalog.sql).
It creates recipes, ingredients, recipe-ingredient links, normalized
substitutions, and precomputed ingredient statistics plus query-specific
indexes.

The SQL file remains version controlled. If the Supabase CLI is configured for
the project, `supabase db push` can apply the same migration instead.

## 3. Validate and import the catalog

First validate the local generated dataset without connecting to PostgreSQL:

```sh
npm run import:recipes -- --dry-run
```

Then expose the server-only variable to the Node import process and import:

```sh
set -a; source .env.local; set +a
npm run import:recipes
```

The importer streams `recipes.json`, `ingredients.json`, and
`recipe-meta.json`, uses 200-record upsert batches, replaces the ingredient
links for each imported recipe, imports substitutions, refreshes ingredient
counts, and verifies recipe, ingredient, and relationship counts. It is safe
to rerun for this same catalog: primary keys and upserts prevent duplicates.

The current cleaned JSON does not retain original source quantity strings, so
`recipe_ingredients.original_quantity` is null for this first import. The
field is present for a later raw-source importer; no quantity is invented.

To adjust the database batch size for a constrained connection:

```sh
npm run import:recipes -- --batch-size 100
```
