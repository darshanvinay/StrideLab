import 'server-only';

import { getDatabasePool } from './db';
import { QUESTION_SQL, RESULTS_SQL, VIABLE_SQL } from './catalog-sql';
import type { DiscoveryCard, DiscoveryInput, DiscoveryResponse } from './discovery';
import type { Ingredient } from './types';

type Metadata = { ingredients: Ingredient[]; cuisines: string[] };
let metadataPromise: Promise<Metadata> | null = null;

async function discoveryMetadata(): Promise<Metadata> {
  if (!metadataPromise) {
    const db = getDatabasePool();
    metadataPromise = Promise.all([
      db.query<Ingredient>('select id, category, is_staple as "isStaple" from ingredients order by category, id'),
      db.query<{ cuisine: string }>('select distinct cuisine from recipes where cuisine is not null order by cuisine'),
    ]).then(([ingredients, cuisines]) => ({
      ingredients: ingredients.rows,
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
  const known = [...new Set([...input.have, ...input.haveNot, ...input.asked])];
  const shared: [string | null, string[]] = [input.cuisine ?? null, input.haveNot];

  const [metadata, total, question, results] = await Promise.all([
    discoveryMetadata(),
    db.query<{ count: string }>(`select count(*) ${VIABLE_SQL}`, shared),
    db.query<{ id: string }>(QUESTION_SQL, [...shared, known]),
    db.query<DiscoveryCard & { required: string[] }>(RESULTS_SQL, [
      ...shared,
      input.have,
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
    question: question.rows[0]?.id ?? null,
    candidateCount,
    results: results.rows,
    cuisines: metadata.cuisines,
    ingredients: metadata.ingredients,
    continueAsking: candidateCount > 5 && Boolean(question.rows[0]),
  };
}
