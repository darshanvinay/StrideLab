import recipes from '../data/recipes.json' with { type: 'json' };
import ingredients from '../data/ingredients.json' with { type: 'json' };
import substitutions from '../data/substitutions.json' with { type: 'json' };
import validation from '../data/recipe-validation.json' with { type: 'json' };
import { evaluateRecipe, visibleByDefault } from '../lib/eligibility';
import type { Ingredient, Recipe, State, Substitution } from '../lib/types';

const catalog = recipes as Recipe[];
const pantryItems = (ingredients as Ingredient[]).filter((item) => !item.isStaple);
const excluded = new Set(Object.keys(validation.invalid));
const sizes = [5, 15, 27];
const totals = new Map(sizes.map((size) => [size, [] as number[]]));

for (let run = 0; run < 200; run++) {
  const size = sizes[run % sizes.length];
  const shuffled = [...pantryItems].sort(() => Math.random() - 0.5).slice(0, size);
  const state: State = {
    have: new Set(shuffled.map((item) => item.id)),
    haveNot: new Set(),
    asked: new Set(),
    mood: {},
  };
  let eligible = 0;
  for (const recipe of catalog) {
    if (excluded.has(recipe.id)) continue;
    const result = evaluateRecipe(
      recipe,
      state,
      ingredients as Ingredient[],
      substitutions as Substitution[],
    );
    if (visibleByDefault(result)) {
      eligible++;
      if (result.missing.length)
        throw new Error(
          `${recipe.id} was visible with uncovered requirements: ${result.missing.join(', ')}`,
        );
    }
  }
  totals.get(size)!.push(eligible);
}

for (const size of sizes) {
  const counts = totals.get(size)!;
  const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
  console.log(`${size}-ingredient pantry: ${mean.toFixed(1)} eligible recipes on average`);
}
console.log('200 randomized pantry checks passed.');
