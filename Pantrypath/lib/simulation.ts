import { createRecipeEngine } from './recipes';
import type { Ingredient, Recipe, State } from './types';

export const DEFAULT_TRIALS = 100;
export const DEFAULT_SEED = 42;
export const TOP_RESULTS_COUNT = 5;
export const SIMULATION_RECIPE_WEIGHT = 1;
export type Strategy = 'adaptive' | 'random';
export type Trial = {
  targetId: string;
  questions: number;
  reachedTop5: boolean;
  finalRank: number;
};

// Local PRNG state is recreated per call; identical inputs produce identical results.
export function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function simulateTrial(
  recipes: readonly Recipe[],
  ingredients: readonly Ingredient[],
  target: Recipe,
  strategy: Strategy,
  seed: number,
): Trial {
  const engine = createRecipeEngine(ingredients);
  const staples = new Set(ingredients.filter((i) => i.isStaple).map((i) => i.id));
  const pantry = new Set([...target.required, ...target.optional, ...staples]);
  // Neutral mood and an initially unknown pantry isolate question-selection performance.
  const state: State = { have: new Set(), haveNot: new Set(), asked: new Set(), mood: {} };
  const order = shuffle(
    [...new Set(recipes.flatMap((r) => r.required))].filter((id) => !staples.has(id)).sort(),
    seededRandom(seed),
  );
  const weights = Object.fromEntries(recipes.map((r) => [r.id, SIMULATION_RECIPE_WEIGHT]));
  let questions = 0;
  while (true) {
    const viable = engine.getViable(recipes, state);
    const ranked = viable
      .map((recipe) => ({ recipe, score: engine.score(recipe, state) }))
      .sort(
        (a, b) =>
          b.score - a.score || (a.recipe.id < b.recipe.id ? -1 : a.recipe.id > b.recipe.id ? 1 : 0),
      );
    const rank = ranked.findIndex((item) => item.recipe.id === target.id) + 1;
    if (rank > 0 && rank <= TOP_RESULTS_COUNT) {
      return { targetId: target.id, questions, reachedTop5: true, finalRank: rank };
    }
    // The baseline follows a shuffled order, skipping ingredients absent from all viable recipes.
    const candidates = new Set(viable.flatMap((r) => r.required));
    const question =
      strategy === 'adaptive'
        ? engine.nextQuestion(viable, weights, state)
        : (order.find((id) => !state.asked.has(id) && candidates.has(id)) ?? null);
    if (question === null)
      return { targetId: target.id, questions, reachedTop5: false, finalRank: rank };
    state.asked.add(question);
    (pantry.has(question) ? state.have : state.haveNot).add(question);
    questions++;
  }
}

export function summarize(trials: readonly Trial[]) {
  // Unresolved targets are reported separately, never presented as successful question counts.
  const counts = trials
    .filter((t) => t.reachedTop5)
    .map((t) => t.questions)
    .sort((a, b) => a - b);
  const n = counts.length;
  return {
    trials: trials.length,
    successes: n,
    unresolved: trials.length - n,
    successRate: trials.length ? n / trials.length : 0,
    median: n ? (counts[Math.floor((n - 1) / 2)] + counts[Math.floor(n / 2)]) / 2 : null,
    mean: n ? counts.reduce((sum, count) => sum + count, 0) / n : null,
    // Nearest-rank percentile.
    p90: n ? counts[Math.ceil(0.9 * n) - 1] : null,
  };
}

export function runSimulation(
  recipes: readonly Recipe[],
  ingredients: readonly Ingredient[],
  n = DEFAULT_TRIALS,
  seed = DEFAULT_SEED,
) {
  if (!Number.isSafeInteger(n) || n < 1) throw new Error('Trials must be a positive safe integer');
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new Error('Seed must be an unsigned 32-bit integer');
  if (!recipes.length) throw new Error('No recipes available for simulation');
  if (new Set(recipes.map((r) => r.id)).size !== recipes.length)
    throw new Error('Recipe IDs must be unique');
  const catalog = new Set(ingredients.map((i) => i.id));
  if (recipes.some((r) => [...r.required, ...r.optional].some((id) => !catalog.has(id)))) {
    throw new Error('Every recipe ingredient must exist in the ingredient catalog');
  }
  const random = seededRandom(seed);
  // Sample with replacement; paired strategies always receive exactly the same targets.
  const targets = Array.from({ length: n }, () => recipes[Math.floor(random() * recipes.length)]);
  const adaptive = targets.map((target, index) =>
    simulateTrial(recipes, ingredients, target, 'adaptive', (seed + index) >>> 0),
  );
  const baseline = targets.map((target, index) =>
    simulateTrial(recipes, ingredients, target, 'random', (seed + index) >>> 0),
  );
  return {
    config: {
      trials: n,
      seed,
      recipeCount: recipes.length,
      ingredientCount: ingredients.length,
      topK: TOP_RESULTS_COUNT,
      sampling: 'with replacement',
      mood: {},
      weights: 'uniform',
      statistics: 'successful trials only; unresolved trials reported separately',
      baseline: 'random order among ingredients required by remaining viable recipes',
      rankingTies: 'recipe ID ascending',
    },
    adaptive: { summary: summarize(adaptive), trials: adaptive },
    baseline: { summary: summarize(baseline), trials: baseline },
  };
}
