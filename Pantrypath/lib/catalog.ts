import 'server-only';

import { getDatabasePool } from './db';
import { METRICS_SQL, QUESTION_SQL, RESULTS_SQL } from './catalog-sql';
import type { DiscoveryCard, DiscoveryInput, DiscoveryResponse } from './discovery';
import type { Ingredient } from './types';
import { canonicalIngredient, normalizeIngredient } from './ingredients';
import { normalizeRecipeTitle } from './text';

type Metadata = {
  ingredients: Ingredient[];
  cuisines: string[];
  dbIdsByCanonical: Map<string, string[]>;
};
let metadataPromise: Promise<Metadata> | null = null;

function canonicalMetadata(
  rows: Array<{ id: string; name: string; category: string; isStaple: boolean; frequency: number }>,
) {
  const grouped = new Map<string, Ingredient>();
  const dbIdsByCanonical = new Map<string, string[]>();
  for (const row of rows) {
    const item = canonicalIngredient(row.id, {
      category:
        row.category === 'grain' ? 'starch' : row.category === 'legume' ? 'protein' : row.category,
      isStaple: row.isStaple,
      frequency: row.frequency,
      aliases: [row.name],
    });
    const previous = grouped.get(item.id);
    dbIdsByCanonical.set(item.id, [...(dbIdsByCanonical.get(item.id) ?? []), row.id]);
    grouped.set(
      item.id,
      previous
        ? {
            ...previous,
            aliases: [...new Set([...(previous.aliases ?? []), ...(item.aliases ?? [])])],
            frequency: (previous.frequency ?? 0) + (item.frequency ?? 0),
            isStaple: previous.isStaple || item.isStaple,
          }
        : item,
    );
  }
  return {
    ingredients: [...grouped.values()].sort(
      (a, b) =>
        a.category.localeCompare(b.category) ||
        (b.frequency ?? 0) - (a.frequency ?? 0) ||
        (a.name ?? a.id).localeCompare(b.name ?? b.id),
    ),
    dbIdsByCanonical,
  };
}

async function discoveryMetadata(): Promise<Metadata> {
  if (!metadataPromise) {
    const db = getDatabasePool();
    metadataPromise = Promise.all([
      db.query<{
        id: string;
        name: string;
        category: string;
        isStaple: boolean;
        frequency: number;
      }>(`select i.id, i.name, i.category,
        i.is_staple as "isStaple", coalesce(s.required_recipe_count, 0)::integer as frequency
        from ingredients i left join ingredient_stats s on s.ingredient_id = i.id
        order by i.category, frequency desc, i.name`),
      db.query<{ cuisine: string }>(
        'select distinct cuisine from recipes where cuisine is not null order by cuisine',
      ),
    ])
      .then(([ingredientRows, cuisines]) => ({
        ...canonicalMetadata(ingredientRows.rows),
        cuisines: cuisines.rows.map((row) => row.cuisine),
      }))
      .catch((error) => {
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
  const expand = (ids: string[]) => [
    ...new Set(ids.flatMap((id) => metadata.dbIdsByCanonical.get(normalizeIngredient(id)) ?? [id])),
  ];
  const have = expand(input.have);
  const picked = expand(input.selected ?? input.have);
  const known = expand([...input.have, ...input.haveNot, ...input.asked]);
  const selectedCategories = [
    ...new Set(
      (input.selected ?? input.have)
        .map(
          (id) =>
            metadata.ingredients.find((item) => item.id === normalizeIngredient(id))?.category,
        )
        .filter((category): category is string => Boolean(category)),
    ),
  ].flatMap((category) =>
    category === 'starch'
      ? ['starch', 'grain']
      : category === 'protein'
        ? ['protein', 'legume']
        : [category],
  );
  const shared: [string | null, string[], boolean, string[], string[]] = [
    input.cuisine ?? null,
    expand(input.haveNot),
    input.showShop ?? false,
    picked,
    [...new Set(selectedCategories)],
  ];

  const [metrics, question, results] = await Promise.all([
    db.query<{ total: number; makeNowCount: number; nearMatchCount: number }>(METRICS_SQL, [
      ...shared,
      have,
    ]),
    db.query<{ id: string; required_count: number; total: number; entropy: number }>(QUESTION_SQL, [
      ...shared,
      have,
      known,
    ]),
    db.query<DiscoveryCard & { required: string[] }>(RESULTS_SQL, [
      ...shared,
      have,
      input.mood.time ?? null,
      input.mood.spice ?? null,
      input.mood.heaviness ?? null,
      input.mood.effort ?? null,
      pageSize,
      page * pageSize,
    ]),
  ]);

  const candidateCount = Number(metrics.rows[0]?.total ?? 0);
  const questionEntropy = Number(question.rows[0]?.entropy ?? 0);
  const questionCap = input.asked.length >= 10;
  const focused = candidateCount > 0 && candidateCount <= 10;
  const lowGain = questionEntropy < 0.18;
  const continueAsking = !focused && !questionCap && !lowGain && Boolean(question.rows[0]);
  return {
    question: continueAsking && question.rows[0] ? normalizeIngredient(question.rows[0].id) : null,
    questionRequiredCount: Number(question.rows[0]?.required_count ?? 0),
    questionEntropy,
    candidateCount,
    makeNowCount: Number(metrics.rows[0]?.makeNowCount ?? 0),
    nearMatchCount: Number(metrics.rows[0]?.nearMatchCount ?? 0),
    results: results.rows.map((row) => ({
      ...row,
      title: normalizeRecipeTitle(row.title),
      missing: [...new Set(row.missing.map(normalizeIngredient))],
      swaps: row.swaps?.map((swap) => ({
        ...swap,
        from: normalizeIngredient(swap.from),
        to: swap.to.map(normalizeIngredient),
      })),
    })),
    cuisines: metadata.cuisines,
    ingredients: metadata.ingredients,
    continueAsking,
    stopReason: focused
      ? 'focused'
      : questionCap
        ? 'question-cap'
        : lowGain
          ? 'low-gain'
          : undefined,
  };
}

let bootstrapPromise: Promise<DiscoveryResponse> | null = null;
export function bootstrapDiscovery() {
  if (!bootstrapPromise)
    bootstrapPromise = discover({
      have: [],
      selected: [],
      haveNot: [],
      asked: [],
      cuisine: null,
      mood: {},
      showShop: false,
      page: 0,
      pageSize: 10,
    }).catch((error) => {
      bootstrapPromise = null;
      throw error;
    });
  return bootstrapPromise;
}
