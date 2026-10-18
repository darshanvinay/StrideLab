/** Import the checked-in PantryPath JSON catalog into PostgreSQL in bounded batches. */
import { createReadStream, promises as fs } from 'node:fs';
import { resolve } from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { canonicalIngredient, normalizeIngredient } from '../lib/ingredients';
import { normalizeRecipeTitle } from '../lib/text';

type Recipe = {
  id: string;
  title: string;
  required: string[];
  optional: string[];
  core?: string[];
  minutes: number;
  spice: number;
  heaviness: number;
  effort: number;
  tags: string[];
};
type SourceIngredient = { id: string; category: string; isStaple: boolean };
type Ingredient = {
  id: string;
  name: string;
  category: string;
  subgroup?: string;
  aliases: string[];
  isStaple: boolean;
  questionLabel?: string;
  icon?: string;
};
type RecipeMeta = {
  cuisine?: string;
  category?: string;
  image?: string;
  description?: string;
  steps?: string[];
  sourceUrl?: string;
};
type Substitution = {
  from: string;
  to: string[];
  note?: string;
  ratio?: string;
  quality?: 'great' | 'good' | 'changes the dish';
};

const ROOT = resolve(import.meta.dirname, '..');
const DEFAULT_BATCH_SIZE = 200;
const DEFAULT_STAPLES = new Set([
  'salt',
  'water',
  'vegetable_oil',
  'olive_oil',
  'canola_oil',
  'black_pepper',
  'sugar',
]);

function isRecipe(value: unknown): value is Recipe {
  const item = value as Partial<Recipe>;
  return (
    !!item &&
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    Array.isArray(item.required) &&
    Array.isArray(item.optional) &&
    Array.isArray(item.tags)
  );
}
function isIngredient(value: unknown): value is SourceIngredient {
  const item = value as Partial<SourceIngredient>;
  return (
    !!item &&
    typeof item.id === 'string' &&
    typeof item.category === 'string' &&
    typeof item.isStaple === 'boolean'
  );
}

/** Stream one top-level JSON array item at a time, keeping only one record in memory. */
async function streamJsonArray(path: string, onValue: (value: unknown) => Promise<void>) {
  const stream = createReadStream(path, { encoding: 'utf8' });
  let started = false,
    depth = 0,
    quoted = false,
    escaped = false,
    value = '';
  for await (const chunk of stream)
    for (const character of chunk) {
      if (!started) {
        if (character === '[') started = true;
        continue;
      }
      if (depth === 0) {
        if (/\s|,/.test(character)) continue;
        if (character === ']') return;
        if (character !== '{') throw new Error(`${path} must contain an array of objects`);
        depth = 1;
        value = character;
        continue;
      }
      value += character;
      if (quoted) {
        if (escaped) escaped = false;
        else if (character === '\\') escaped = true;
        else if (character === '"') quoted = false;
      } else if (character === '"') quoted = true;
      else if (character === '{' || character === '[') depth += 1;
      else if (character === '}' || character === ']') {
        depth -= 1;
        if (depth === 0) await onValue(JSON.parse(value));
      }
    }
  throw new Error(`${path} ended before its JSON array closed`);
}

/** Stream metadata object entries; metadata is intentionally not loaded as one 9 MB object. */
async function streamJsonObject(
  path: string,
  onEntry: (key: string, value: unknown) => Promise<void>,
) {
  const stream = createReadStream(path, { encoding: 'utf8' });
  let started = false,
    depth = 0,
    quoted = false,
    escaped = false,
    entry = '';
  const emit = async () => {
    if (!entry.trim()) return;
    const parsed = JSON.parse(`{${entry}}`) as Record<string, unknown>;
    const [key, value] = Object.entries(parsed)[0] ?? [];
    if (key === undefined) throw new Error(`Invalid metadata entry in ${path}`);
    await onEntry(key, value);
  };
  for await (const chunk of stream)
    for (const character of chunk) {
      if (!started) {
        if (character === '{') started = true;
        continue;
      }
      if (!quoted && depth === 0 && character === '}') {
        await emit();
        return;
      }
      if (!quoted && depth === 0 && character === ',') {
        await emit();
        entry = '';
        continue;
      }
      if (!entry && /\s/.test(character)) continue;
      entry += character;
      if (quoted) {
        if (escaped) escaped = false;
        else if (character === '\\') escaped = true;
        else if (character === '"') quoted = false;
      } else if (character === '"') quoted = true;
      else if (character === '{' || character === '[') depth += 1;
      else if (character === '}' || character === ']') depth -= 1;
    }
  throw new Error(`${path} ended before its JSON object closed`);
}

function placeholders(rows: readonly unknown[][], width: number) {
  const values = rows.flat();
  const sql = rows
    .map(
      (_, row) =>
        `(${Array.from({ length: width }, (_, column) => `$${row * width + column + 1}`).join(', ')})`,
    )
    .join(', ');
  return { sql, values };
}

async function upsertIngredients(client: PoolClient, rows: Ingredient[]) {
  const query = placeholders(
    rows.map((item) => [
      item.id,
      item.name,
      item.category,
      item.isStaple,
      item.aliases,
      item.subgroup ?? null,
      item.questionLabel ?? null,
      item.icon ?? null,
    ]),
    8,
  );
  await client.query(
    `insert into ingredients
    (id, name, category, is_staple, aliases, subgroup, question_label, icon)
    values ${query.sql}
    on conflict (id) do update set name = excluded.name, category = excluded.category,
      is_staple = excluded.is_staple, aliases = excluded.aliases, subgroup = excluded.subgroup,
      question_label = excluded.question_label, icon = excluded.icon`,
    query.values,
  );
}

async function upsertRecipes(client: PoolClient, rows: Recipe[]) {
  const query = placeholders(
    rows.map((item) => [
      item.id,
      normalizeRecipeTitle(item.title),
      item.minutes,
      item.spice,
      item.heaviness,
      item.effort,
      item.tags,
    ]),
    7,
  );
  await client.query(
    `insert into recipes (id, title, minutes, spice, heaviness, effort, tags) values ${query.sql}
    on conflict (id) do update set title = excluded.title, minutes = excluded.minutes, spice = excluded.spice,
      heaviness = excluded.heaviness, effort = excluded.effort, tags = excluded.tags, updated_at = now()`,
    query.values,
  );
  await client.query('delete from recipe_ingredients where recipe_id = any($1::text[])', [
    rows.map((row) => row.id),
  ]);
  const links = rows.flatMap((recipe) =>
    [...new Set(recipe.required.map(normalizeIngredient)).values()]
      .map(
        (ingredient) =>
          [
            recipe.id,
            ingredient,
            true,
            (recipe.core ?? []).map(normalizeIngredient).includes(ingredient),
            null,
          ] as unknown[],
      )
      .concat(
        [...new Set(recipe.optional.map(normalizeIngredient))]
          .filter((ingredient) => !recipe.required.map(normalizeIngredient).includes(ingredient))
          .map((ingredient) => [recipe.id, ingredient, false, false, null] as unknown[]),
      ),
  );
  if (links.length) {
    const linkQuery = placeholders(links, 5);
    await client.query(
      `insert into recipe_ingredients (recipe_id, ingredient_id, is_required, is_core, original_quantity) values ${linkQuery.sql}`,
      linkQuery.values,
    );
  }
}

async function updateMetadata(client: PoolClient, rows: Array<[string, RecipeMeta]>) {
  const query = placeholders(
    rows.map(([id, meta]) => [
      id,
      meta.cuisine ?? null,
      meta.category ?? null,
      meta.image ?? null,
      meta.description ?? null,
      JSON.stringify(meta.steps ?? []),
      meta.sourceUrl ?? null,
    ]),
    7,
  );
  await client.query(
    `update recipes as recipe set cuisine = source.cuisine, category = source.category,
    image_url = source.image_url, description = source.description, instructions = source.instructions::jsonb,
    source_url = source.source_url, updated_at = now()
    from (values ${query.sql}) as source(id, cuisine, category, image_url, description, instructions, source_url)
    where recipe.id = source.id`,
    query.values,
  );
}

async function importSubstitutions(
  client: PoolClient,
  substitutions: Substitution[],
  ingredientIds: ReadonlySet<string>,
) {
  await client.query('delete from substitutions');
  let skipped = 0;
  for (const substitution of substitutions) {
    // The initial 400-ingredient catalog cannot represent a replacement that
    // refers to an omitted ingredient. Skip the whole bundle, never a portion.
    if (
      !ingredientIds.has(substitution.from) ||
      substitution.to.some((id) => !ingredientIds.has(id))
    ) {
      skipped++;
      continue;
    }
    const inserted = await client.query<{ id: string }>(
      'insert into substitutions (from_ingredient_id, note, ratio, quality) values ($1, $2, $3, $4) returning id',
      [
        substitution.from,
        substitution.note ?? '',
        substitution.ratio ?? null,
        substitution.quality ?? 'good',
      ],
    );
    for (const ingredient of substitution.to)
      await client.query(
        'insert into substitution_replacements (substitution_id, ingredient_id) values ($1, $2)',
        [inserted.rows[0].id, ingredient],
      );
  }
  return skipped;
}

async function verify(
  client: PoolClient,
  expectedRecipes: number,
  expectedIngredients: number,
  expectedLinks: number,
) {
  const result = await client.query<{
    recipes: string;
    ingredients: string;
    links: string;
    dangling: string;
  }>(`select
    (select count(*) from recipes) as recipes, (select count(*) from ingredients) as ingredients,
    (select count(*) from recipe_ingredients) as links,
    (select count(*) from recipe_ingredients ri left join ingredients i on i.id = ri.ingredient_id where i.id is null) as dangling`);
  const counts = result.rows[0];
  if (
    Number(counts.recipes) !== expectedRecipes ||
    Number(counts.ingredients) !== expectedIngredients ||
    Number(counts.links) !== expectedLinks ||
    Number(counts.dangling) !== 0
  )
    throw new Error(`Import verification failed: ${JSON.stringify(counts)}`);
  console.log(
    `Verified ${counts.recipes} recipes, ${counts.ingredients} ingredients, and ${counts.links} ingredient links.`,
  );
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const batchSizeIndex = process.argv.indexOf('--batch-size');
  const batchSize =
    batchSizeIndex >= 0 ? Number(process.argv[batchSizeIndex + 1]) : DEFAULT_BATCH_SIZE;
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 500)
    throw new Error('--batch-size must be an integer from 1 to 500');
  const files = {
    recipes: resolve(ROOT, 'data/recipes.json'),
    ingredients: resolve(ROOT, 'data/ingredients.json'),
    metadata: resolve(ROOT, 'data/recipe-meta.json'),
    substitutions: resolve(ROOT, 'data/substitutions.json'),
    validation: resolve(ROOT, 'data/recipe-validation.json'),
  };
  await Promise.all(Object.values(files).map((path) => fs.access(path)));
  const ingredientGroups = new Map<string, Ingredient>();
  await streamJsonArray(files.ingredients, async (value) => {
    if (!isIngredient(value)) throw new Error('Invalid ingredient record');
    const category =
      value.category === 'grain'
        ? 'starch'
        : value.category === 'legume'
          ? 'protein'
          : value.category;
    const canonical = canonicalIngredient(value.id, {
      category,
      isStaple: DEFAULT_STAPLES.has(normalizeIngredient(value.id)),
    });
    const existing = ingredientGroups.get(canonical.id);
    ingredientGroups.set(
      canonical.id,
      existing
        ? {
            ...existing,
            isStaple: existing.isStaple || canonical.isStaple,
            aliases: [
              ...new Set([
                ...existing.aliases,
                ...canonical.aliases,
                value.id.replaceAll('-', ' '),
              ]),
            ],
          }
        : canonical,
    );
  });
  const ingredients = [...ingredientGroups.values()].sort((a, b) => a.id.localeCompare(b.id));
  let recipeCount = 0,
    linkCount = 0,
    metadataCount = 0,
    malformed = 0;
  if (dryRun) {
    await streamJsonArray(files.recipes, async (value) => {
      if (isRecipe(value)) {
        recipeCount++;
        linkCount += new Set([...value.required, ...value.optional].map(normalizeIngredient)).size;
      } else malformed++;
    });
    await streamJsonObject(files.metadata, async (_id, value) => {
      if (!value || typeof value !== 'object') throw new Error('Invalid recipe metadata record');
      metadataCount++;
    });
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          recipes: recipeCount,
          ingredients: ingredients.length,
          recipeMetadata: metadataCount,
          ingredientLinks: linkCount,
          malformed,
        },
        null,
        2,
      ),
    );
    if (malformed) process.exitCode = 1;
    return;
  }
  if (!process.env.DATABASE_URL)
    throw new Error(
      'DATABASE_URL is required. Copy .env.example to .env.local and set the Supabase transaction-pooler URL.',
    );
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 2,
  });
  const client = await pool.connect();
  try {
    await client.query('begin');
    // A catalog import is a complete snapshot. Clearing dependent tables inside
    // the transaction prevents stale pre-canonical IDs from surviving a re-import.
    await client.query('delete from substitution_replacements');
    await client.query('delete from substitutions');
    await client.query('delete from ingredient_stats');
    await client.query('delete from recipe_ingredients');
    await client.query('delete from ingredients');
    await client.query('delete from recipes');
    await upsertIngredients(client, ingredients);
    let batch: Recipe[] = [];
    await streamJsonArray(files.recipes, async (value) => {
      if (!isRecipe(value)) {
        malformed++;
        console.error('Skipping malformed recipe record');
        return;
      }
      batch.push(value);
      recipeCount++;
      linkCount += new Set([...value.required, ...value.optional].map(normalizeIngredient)).size;
      if (batch.length === batchSize) {
        await upsertRecipes(client, batch);
        console.log(`Imported ${recipeCount} recipes`);
        batch = [];
      }
    });
    if (batch.length) await upsertRecipes(client, batch);
    let metadataBatch: Array<[string, RecipeMeta]> = [];
    await streamJsonObject(files.metadata, async (id, value) => {
      metadataBatch.push([id, value as RecipeMeta]);
      if (metadataBatch.length === batchSize) {
        await updateMetadata(client, metadataBatch);
        metadataBatch = [];
      }
    });
    if (metadataBatch.length) await updateMetadata(client, metadataBatch);
    const substitutions = JSON.parse(
      await fs.readFile(files.substitutions, 'utf8'),
    ) as Substitution[];
    const canonicalSubstitutions = substitutions.map((item) => ({
      ...item,
      from: normalizeIngredient(item.from),
      to: item.to.map(normalizeIngredient),
    }));
    const skippedSubstitutions = await importSubstitutions(
      client,
      canonicalSubstitutions,
      new Set(ingredients.map((ingredient) => ingredient.id)),
    );
    const validation = JSON.parse(await fs.readFile(files.validation, 'utf8')) as {
      invalid?: Record<string, string[]>;
    };
    for (const [id, issues] of Object.entries(validation.invalid ?? {}))
      await client.query(
        'update recipes set is_valid = false, validation_issues = $2::text[] where id = $1',
        [id, issues],
      );
    await client.query(`insert into ingredient_stats (ingredient_id, required_recipe_count, refreshed_at)
      select ingredient_id, count(*), now() from recipe_ingredients where is_required group by ingredient_id
      on conflict (ingredient_id) do update set required_recipe_count = excluded.required_recipe_count, refreshed_at = excluded.refreshed_at`);
    await verify(client, recipeCount, ingredients.length, linkCount);
    await client.query('commit');
    console.log(
      `Import complete. ${malformed} malformed recipes and ${skippedSubstitutions} unsupported substitutions skipped.`,
    );
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
