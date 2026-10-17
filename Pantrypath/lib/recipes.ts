import type { Ingredient, OneAway, Recipe, RecipeWeights, State, Substitution } from './types';

export const COMPLETENESS_WEIGHT = 1;
export const MOOD_FIT_WEIGHT = 1;
export const ENTROPY_TIE_EPSILON = 1e-12;
export const MOOD_DIMENSIONS = ['heaviness', 'spice', 'effort'] as const;

export function getViable(recipes: readonly Recipe[], state: State): Recipe[] {
  return recipes.filter((recipe) => !recipe.required.some((id) => state.haveNot.has(id)));
}

export function binaryEntropy(p: number): number {
  return p <= 0 || p >= 1 ? 0 : -p * Math.log2(p) - (1 - p) * Math.log2(1 - p);
}

// Inject catalogs for independent tests/datasets; exported defaults use bundled data.
export function createRecipeEngine(
  ingredients: readonly Ingredient[],
  substitutions: readonly Substitution[] = [],
) {
  const staples = new Set(ingredients.filter((i) => i.isStaple).map((i) => i.id));
  const replacements = substitutions.map((s) => ({ ...s, to: [...s.to] }));
  const owned = (id: string, state: State) => staples.has(id) || state.have.has(id);

  function score(recipe: Recipe, state: State): number {
    const required = [...new Set(recipe.required)];
    // A recipe without requirements is complete. Time is not a requested moodFit dimension.
    const completeness =
      required.length === 0
        ? 1
        : required.filter((id) => owned(id, state)).length / required.length;
    const moodFit = -MOOD_DIMENSIONS.reduce((sum, dimension) => {
      const desired = state.mood[dimension];
      return sum + (desired === undefined ? 0 : Math.abs(recipe[dimension] - desired));
    }, 0);
    return COMPLETENESS_WEIGHT * completeness + MOOD_FIT_WEIGHT * moodFit;
  }

  function nextQuestion(
    viable: readonly Recipe[],
    weights: RecipeWeights,
    state: State,
  ): string | null {
    // Absent weights default to 1; zero weights are allowed, negatives/nonfinite values are errors.
    const weighted = viable.map((recipe) => {
      const weight = weights[recipe.id] ?? 1;
      if (!Number.isFinite(weight) || weight < 0)
        throw new Error(`Invalid weight for ${recipe.id}`);
      return { recipe, weight };
    });
    // Scaling preserves shares and prevents overflow with large finite weights.
    const scale = weighted.reduce((max, item) => Math.max(max, item.weight), 0);
    if (scale === 0) return null;
    let total = 0;
    const shares = new Map<string, number>();
    for (const { recipe, weight } of weighted) {
      const scaled = weight / scale;
      total += scaled;
      for (const id of new Set(recipe.required)) {
        if (staples.has(id) || state.asked.has(id) || state.have.has(id) || state.haveNot.has(id))
          continue;
        shares.set(id, (shares.get(id) ?? 0) + scaled);
      }
    }
    let best: string | null = null;
    let bestEntropy = -Infinity;
    let bestShare = -Infinity;
    for (const id of [...shares.keys()].sort()) {
      const p = shares.get(id)! / total;
      if (p <= 0 || p >= 1) continue;
      const entropy = binaryEntropy(p);
      // Entropy is primary; an entropy tie favors the larger no-answer elimination share.
      if (
        entropy > bestEntropy + ENTROPY_TIE_EPSILON ||
        (Math.abs(entropy - bestEntropy) <= ENTROPY_TIE_EPSILON && p > bestShare)
      ) {
        best = id;
        bestEntropy = entropy;
        bestShare = p;
      }
    }
    return best;
  }

  function oneAway(recipes: readonly Recipe[], state: State): OneAway[] {
    return recipes.flatMap((recipe) => {
      const missing = [...new Set(recipe.required)].filter((id) => !owned(id, state));
      if (missing.length !== 1) return [];
      // `to` is a complete replacement bundle. Only suggest bundles already owned.
      const suggestions = replacements.filter(
        (s) =>
          s.from === missing[0] &&
          s.to.length > 0 &&
          s.to.every((id) => id !== missing[0] && owned(id, state) && !state.haveNot.has(id)),
      );
      return [
        {
          recipe,
          missing: missing[0],
          substitutions: suggestions.map((s) => ({ ...s, to: [...s.to] })),
        },
      ];
    });
  }

  return { getViable, score, nextQuestion, oneAway };
}
