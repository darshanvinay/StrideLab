import 'server-only';

import { getDatabasePool } from './db';
import { QUESTION_SQL, RESULTS_SQL, VIABLE_SQL } from './catalog-sql';
import type { DiscoveryCard, DiscoveryInput, DiscoveryResponse } from './discovery';
import type { Ingredient } from './types';
import { canonicalIngredient, normalizeIngredient } from './ingredients';

type Metadata = { ingredients: Ingredient[]; cuisines: string[]; dbIdsByCanonical: Map<string, string[]> };
let metadataPromise: Promise<Metadata> | null = null;

function canonicalMetadata(rows: Array<{ id: string; name: string; category: string; isStaple: boolean; frequency: number }>) {
  const grouped = new Map<string, Ingredient>();
  const dbIdsByCanonical = new Map<string, string[]>();
  for (const row of rows) {
    const item = canonicalIngredient(row.id, {
      category: row.category === 'grain' ? 'starch' : row.category === 'legume' ? 'protein' : row.category,
      isStaple: row.isStaple,
      frequency: row.frequency,
      aliases: [row.name],
    });
    const previous = grouped.get(item.id);
    dbIdsByCanonical.set(item.id, [...(dbIdsByCanonical.get(item.id) ?? []), row.id]);
    grouped.set(item.id, previous ? {
      ...previous,
      aliases: [...new Set([...(previous.aliases ?? []), ...(item.aliases ?? [])])],
      frequency: (previous.frequency ?? 0) + (item.frequency ?? 0),
      isStaple: previous.isStaple || item.isStaple,
    } : item);
  }
  return {
    ingredients: [...grouped.values()].sort((a, b) => a.category.localeCompare(b.category) || (b.frequency ?? 0) - (a.frequency ?? 0) || (a.name ?? a.id).localeCompare(b.name ?? b.id)),
    dbIdsByCanonical,
  };
}

async function discoveryMetadata(): Promise<Metadata> {
  if (!metadataPromise) {
    const db = getDatabasePool();
    metadataPromise = Promise.all([
      db.query<{ id: string; name: string; category: string; isStaple: boolean; frequency: number }>(`select i.id, i.name, i.category,
        i.is_staple as "isStaple", coalesce(s.required_recipe_count, 0)::integer as frequency
        from ingredients i left join ingredient_stats s on s.ingredient_id = i.id
        order by i.category, frequency desc, i.name`),
      db.query<{ cuisine: string }>('select distinct cuisine from recipes where cuisine is not null order by cuisine'),
    ]).then(([ingredientRows, cuisines]) => ({
      ...canonicalMetadata(ingredientRows.rows),
      cuisines: cuisines.rows.map(row => row.cuisine),
    })).catch(error => {
      // A transient metadata failure must be retryable on the next request.
      metadataPromise = null;
      throw error;
    });
  }
  return metadataPromise;
}

export async function discover(input: DiscoveryInput): Promise<DiscoveryResponse> {
  const db = getDatabasePool();
  const page = input.page ?? 0;
  const pageSize = input.pageSize ?? 20;
  const metadata = await discoveryMetadata();
  const expand = (ids: string[]) => [...new Set(ids.flatMap(id => metadata.dbIdsByCanonical.get(normalizeIngredient(id)) ?? [id]))];
  const known = expand([...input.have, ...input.haveNot, ...input.asked]);
  const shared: [string | null, string[]] = [input.cuisine ?? null, expand(input.haveNot)];

  const [total, question, results] = await Promise.all([
    db.query<{ count: string }>(`select count(*) ${VIABLE_SQL}`, shared),
    db.query<{ id: string; required_count: number; total: number }>(QUESTION_SQL, [...shared, known]),
    db.query<DiscoveryCard & { required: string[] }>(RESULTS_SQL, [
      ...shared,
      expand(input.have),
      input.mood.time ?? null,
      input.mood.spice ?? null,
      input.mood.heaviness ?? null,
      input.mood.effort ?? null,
      pageSize,
      page * pageSize,
    ]),
  ]);

  const candidateCount = Number(total.rows[0]?.count ?? 0);
  return {
    question: question.rows[0] ? normalizeIngredient(question.rows[0].id) : null,
    questionRequiredCount: Number(question.rows[0]?.required_count ?? 0),
    candidateCount,
    results: results.rows.map(row => ({ ...row, missing: [...new Set(row.missing.map(normalizeIngredient))] })),
    cuisines: metadata.cuisines,
    ingredients: metadata.ingredients,
    continueAsking: candidateCount > 10 && Boolean(question.rows[0]),
  };
}
