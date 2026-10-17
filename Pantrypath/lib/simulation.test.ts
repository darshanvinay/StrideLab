import { expect, it } from 'vitest';
import { runSimulation, simulateTrial, summarize } from './simulation';
import type { Ingredient, Recipe } from './types';

const recipes: Recipe[] = Array.from({ length: 12 }, (_, i) => ({
  id: `r${String(i).padStart(2, '0')}`,
  title: `Recipe ${i}`,
  required: [`ingredient-${i}`, 'salt'],
  optional: [],
  minutes: 10,
  spice: 0,
  heaviness: 0,
  effort: 0,
  tags: [],
}));
const ingredients: Ingredient[] = [
  ...recipes.map((_, i) => ({ id: `ingredient-${i}`, category: 'other', isStaple: false })),
  { id: 'salt', category: 'other', isStaple: true },
];

it('repeats paired trials deterministically without mutating input', () => {
  const before = structuredClone({ recipes, ingredients });
  const first = runSimulation(recipes, ingredients, 30, 17);
  expect(runSimulation(recipes, ingredients, 30, 17)).toEqual(first);
  expect(first.adaptive.trials.map((t) => t.targetId)).toEqual(
    first.baseline.trials.map((t) => t.targetId),
  );
  expect(first.adaptive.summary.successes).toBe(30);
  expect(first.baseline.summary.successes).toBe(30);
  expect({ recipes, ingredients }).toEqual(before);
});

it('checks top five before asking any questions', () => {
  expect(simulateTrial(recipes, ingredients, recipes[0], 'adaptive', 1).questions).toBe(0);
});

it('answers optional ingredients truthfully and keeps the target viable', () => {
  const custom = recipes.map((r) => ({ ...r, optional: ['ingredient-0'] }));
  for (const strategy of ['adaptive', 'random'] as const) {
    const trial = simulateTrial(custom, ingredients, custom[11], strategy, 42);
    expect(trial.reachedTop5).toBe(true);
    expect(trial.finalRank).toBeGreaterThan(0);
    expect(trial.questions).toBeLessThanOrEqual(12);
  }
});

it('terminates and reports indistinguishable targets as unresolved', () => {
  const identical = recipes.map((r) => ({ ...r, required: ['salt'] }));
  for (const strategy of ['adaptive', 'random'] as const) {
    expect(simulateTrial(identical, ingredients, identical[11], strategy, 1)).toMatchObject({
      reachedTop5: false,
      questions: 0,
      finalRank: 12,
    });
  }
});

it('reports median, mean, nearest-rank p90, and failures honestly', () => {
  const trials = [0, 1, 2, 9].map((questions) => ({
    targetId: 'a',
    questions,
    reachedTop5: true,
    finalRank: 1,
  }));
  trials.push({ targetId: 'b', questions: 20, reachedTop5: false, finalRank: 6 });
  expect(summarize(trials)).toEqual({
    trials: 5,
    successes: 4,
    unresolved: 1,
    successRate: 0.8,
    median: 1.5,
    mean: 3,
    p90: 9,
  });
  expect(summarize([])).toMatchObject({ median: null, mean: null, p90: null });
});

it('rejects invalid counts, seeds, IDs, and missing ingredient catalog entries', () => {
  for (const count of [0, -1, 1.5, NaN])
    expect(() => runSimulation(recipes, ingredients, count)).toThrow();
  expect(() => runSimulation([], ingredients)).toThrow('No recipes');
  expect(() => runSimulation(recipes, ingredients, 1, -1)).toThrow('Seed');
  expect(() => runSimulation([recipes[0], recipes[0]], ingredients)).toThrow('unique');
  expect(() => runSimulation(recipes, [])).toThrow('catalog');
});
