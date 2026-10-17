import { describe, expect, it } from 'vitest';
import { binaryEntropy, createRecipeEngine, getViable } from './recipes';
import type { Ingredient, Recipe, State } from './types';

const ingredient = (id: string, isStaple = false): Ingredient => ({
  id,
  category: 'other',
  isStaple,
});
const engine = createRecipeEngine(
  [ingredient('salt', true), ingredient('oil', true)],
  [
    { from: 'egg', to: ['flax', 'water'], note: 'Replacement bundle' },
    { from: 'egg', to: ['tofu'] },
  ],
);
const state = (patch: Partial<State> = {}): State => ({
  have: new Set(),
  haveNot: new Set(),
  asked: new Set(),
  mood: {},
  ...patch,
});
const recipe = (id: string, required: string[], patch: Partial<Recipe> = {}): Recipe => ({
  id,
  title: id,
  required,
  optional: [],
  minutes: 20,
  spice: 0,
  heaviness: 0,
  effort: 0,
  tags: [],
  ...patch,
});

describe('getViable', () => {
  it('eliminates required absences but ignores optional absences and unknowns', () => {
    const recipes = [recipe('a', ['egg']), recipe('b', ['rice'], { optional: ['egg'] })];
    expect(getViable(recipes, state({ haveNot: new Set(['egg']) }))).toEqual([recipes[1]]);
    expect(getViable(recipes, state())).toEqual(recipes);
    expect(getViable([], state())).toEqual([]);
  });
});

describe('score', () => {
  it('counts known ingredients and staples with set semantics', () => {
    expect(
      engine.score(recipe('a', ['egg', 'salt', 'rice', 'rice']), state({ have: new Set(['egg']) })),
    ).toBeCloseTo(2 / 3);
  });
  it('subtracts differences including explicitly chosen zero values', () => {
    const r = recipe('a', ['egg'], { spice: 3, heaviness: 2, effort: 1 });
    expect(
      engine.score(
        r,
        state({ have: new Set(['egg']), mood: { spice: 0, heaviness: 1, effort: 1 } }),
      ),
    ).toBe(-3);
    expect(engine.score(r, state({ mood: { time: 10 } }))).toBe(0);
  });
  it('treats empty requirements as complete', () => {
    expect(engine.score(recipe('a', []), state())).toBe(1);
  });
});

describe('nextQuestion', () => {
  it('maximizes weighted entropy and ignores optional ingredients', () => {
    const recipes = [
      recipe('a', ['x'], { optional: ['optional'] }),
      recipe('b', ['y']),
      recipe('c', ['z']),
    ];
    expect(engine.nextQuestion(recipes, { a: 8, b: 5, c: 3 }, state())).toBe('x');
    expect(binaryEntropy(0.5)).toBe(1);
    expect(binaryEntropy(0)).toBe(0);
    expect(binaryEntropy(1)).toBe(0);
  });
  it('prefers a larger no-elimination share on symmetric entropy ties', () => {
    const recipes = [recipe('a', ['z']), recipe('b', ['z']), recipe('c', ['a'])];
    expect(engine.nextQuestion(recipes, {}, state())).toBe('z');
  });
  it('uses stable alphabetical ties and deduplicates required ingredients', () => {
    const recipes = [recipe('1', ['b', 'b', 'a']), recipe('2', ['c'])];
    expect(engine.nextQuestion(recipes, {}, state())).toBe('a');
    expect(engine.nextQuestion([...recipes].reverse(), {}, state())).toBe('a');
  });
  it('skips staples, known/asked ingredients, and shares 0 or 1', () => {
    const recipes = [
      recipe('1', ['salt', 'all', 'yes', 'no', 'asked', 'zero']),
      recipe('2', ['all']),
    ];
    const s = state({
      have: new Set(['yes']),
      haveNot: new Set(['no']),
      asked: new Set(['asked', 'zero']),
    });
    expect(engine.nextQuestion(recipes, {}, s)).toBeNull();
    expect(
      engine.nextQuestion([recipe('1', ['x']), recipe('2', ['y'])], { '1': 0, '2': 1 }, state()),
    ).toBeNull();
  });
  it('handles empty and zero weight pools and rejects invalid weights', () => {
    expect(engine.nextQuestion([], {}, state())).toBeNull();
    expect(engine.nextQuestion([recipe('1', ['x'])], { '1': 0 }, state())).toBeNull();
    for (const weight of [-1, NaN, Infinity]) {
      expect(() => engine.nextQuestion([recipe('1', ['x'])], { '1': weight }, state())).toThrow(
        'Invalid weight',
      );
    }
    expect(
      engine.nextQuestion(
        [recipe('1', ['x']), recipe('2', ['y'])],
        { '1': 1e308, '2': 1e308 },
        state(),
      ),
    ).toBe('x');
  });
});

describe('oneAway', () => {
  it('includes exactly one missing required ingredient, even when explicitly unavailable', () => {
    const recipes = [
      recipe('one', ['salt', 'egg', 'egg']),
      recipe('none', ['salt']),
      recipe('two', ['egg', 'rice']),
    ];
    const s = state({ have: new Set(['flax', 'water']), haveNot: new Set(['egg']) });
    expect(engine.oneAway(recipes, s)).toEqual([
      {
        recipe: recipes[0],
        missing: 'egg',
        substitutions: [{ from: 'egg', to: ['flax', 'water'], note: 'Replacement bundle' }],
      },
    ]);
  });
  it('requires the complete replacement bundle and keeps recipes without suggestions', () => {
    const [result] = engine.oneAway([recipe('one', ['egg'])], state({ have: new Set(['flax']) }));
    expect(result.substitutions).toEqual([]);
  });
  it('uses staples in replacement bundles and prevents mutation of the catalog', () => {
    const substitutions = [{ from: 'egg', to: ['oil'] }];
    const custom = createRecipeEngine([ingredient('oil', true)], substitutions);
    substitutions[0].to.push('unknown');
    const recipes = [recipe('one', ['egg'])];
    const result = custom.oneAway(recipes, state());
    expect(result[0].substitutions[0].to).toEqual(['oil']);
    result[0].substitutions[0].to.push('changed');
    expect(custom.oneAway(recipes, state())[0].substitutions[0].to).toEqual(['oil']);
  });
});

it('does not mutate recipes or state', () => {
  const recipes = [recipe('a', ['egg', 'salt']), recipe('b', ['rice'])];
  const s = state({ have: new Set(['salt']) });
  const before = structuredClone({ recipes, s });
  engine.getViable(recipes, s);
  engine.score(recipes[0], s);
  engine.nextQuestion(recipes, {}, s);
  engine.oneAway(recipes, s);
  expect({ recipes, s }).toEqual(before);
});
