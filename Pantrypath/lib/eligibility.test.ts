import { describe, expect, it } from 'vitest';
import { evaluateRecipe, visibleByDefault } from './eligibility';
import type { Ingredient, Recipe, State, Substitution } from './types';
import recipes from '../data/recipes.json';
import catalogIngredients from '../data/ingredients.json';

const ingredients: Ingredient[] = [
  { id: 'salt', category: 'seasoning', isStaple: true },
  { id: 'chicken', category: 'protein', isStaple: false },
  { id: 'garlic', category: 'pantry', isStaple: false },
  { id: 'garlic_powder', category: 'seasoning', isStaple: false },
  { id: 'paprika', category: 'seasoning', isStaple: false },
];
const recipe = (overrides: Partial<Recipe> = {}): Recipe => ({
  id: 'dinner',
  title: 'Chicken dinner',
  required: ['chicken', 'garlic', 'salt'],
  optional: ['paprika'],
  core: ['chicken'],
  minutes: 20,
  spice: 1,
  heaviness: 1,
  effort: 1,
  tags: [],
  ...overrides,
});
const state = (have: string[], haveNot: string[] = []): State => ({
  have: new Set(have),
  haveNot: new Set(haveNot),
  asked: new Set(),
  mood: {},
});

describe('recipe eligibility', () => {
  it('marks all-owned recipes ready, assumes staples, and ignores optional ingredients', () => {
    const result = evaluateRecipe(recipe(), state(['chicken', 'garlic']), ingredients, []);
    expect(result).toMatchObject({ tier: 'ready', missing: [], coveredCount: 3 });
    expect(result.staples).toEqual(['salt']);
  });

  it('accepts an owned great swap', () => {
    const swaps: Substitution[] = [{ from: 'garlic', to: ['garlic_powder'], quality: 'great' }];
    const result = evaluateRecipe(
      recipe(),
      state(['chicken', 'garlic_powder']),
      ingredients,
      swaps,
    );
    expect(result.tier).toBe('swaps');
    expect(result.swaps[0]).toMatchObject({
      missingId: 'garlic',
      substituteIds: ['garlic_powder'],
    });
  });

  it('does not qualify a changes-the-dish swap', () => {
    const swaps: Substitution[] = [
      { from: 'garlic', to: ['paprika'], quality: 'changes the dish' },
    ];
    expect(evaluateRecipe(recipe(), state(['chicken', 'paprika']), ingredients, swaps).tier).toBe(
      'missing',
    );
  });

  it('never automatically substitutes a core ingredient', () => {
    const swaps: Substitution[] = [{ from: 'chicken', to: ['garlic'], quality: 'good' }];
    const result = evaluateRecipe(recipe(), state(['garlic']), ingredients, swaps);
    expect(result.missing).toContain('chicken');
    expect(result.swaps).toHaveLength(0);
  });

  it('treats a No answer as missing even for a staple', () => {
    expect(
      evaluateRecipe(recipe(), state(['chicken', 'garlic'], ['salt']), ingredients, []).missing,
    ).toEqual(['salt']);
  });

  it('hides recipes missing three or more by default', () => {
    const result = evaluateRecipe(
      recipe({ required: ['chicken', 'garlic', 'paprika', 'salt'] }),
      state([], ['salt']),
      ingredients,
      [],
    );
    expect(result.missing).toHaveLength(4);
    expect(visibleByDefault(result)).toBe(false);
  });

  it('keeps Prawn Curry out of ready and swaps when only garlic and onion are owned', () => {
    const prawnCurry = (recipes as Recipe[]).find((item) => item.id === 'food-448834');
    expect(prawnCurry?.required).toEqual(
      expect.arrayContaining(['shrimp', 'rice', 'garlic', 'onion', 'turmeric']),
    );
    const result = evaluateRecipe(
      prawnCurry!,
      state(['garlic', 'onion']),
      catalogIngredients as Ingredient[],
      [],
    );
    expect(result.tier).toBe('missing');
    expect(result.missing).toContain('shrimp');
    expect(result.missing.length).toBeGreaterThanOrEqual(3);
    expect(visibleByDefault(result)).toBe(false);
  });
});
