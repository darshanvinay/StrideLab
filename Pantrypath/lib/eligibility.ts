import type { Ingredient, Recipe, State, Substitution, SubstitutionQuality } from './types';

export type AppliedSwap = {
  missingId: string;
  substituteIds: string[];
  ratio?: string;
  quality: Exclude<SubstitutionQuality, 'changes the dish'>;
  note?: string;
};

export type RecipeEligibility = {
  tier: 'ready' | 'swaps' | 'missing';
  requiredCount: number;
  coveredCount: number;
  owned: string[];
  staples: string[];
  swaps: AppliedSwap[];
  missing: string[];
  suggestions: Substitution[];
};

const ELIGIBLE_QUALITIES = new Set<SubstitutionQuality>(['great', 'good']);

export function evaluateRecipe(
  recipe: Recipe,
  state: Pick<State, 'have' | 'haveNot'>,
  ingredients: readonly Ingredient[],
  substitutions: readonly Substitution[],
): RecipeEligibility {
  const staples = new Set(ingredients.filter((item) => item.isStaple).map((item) => item.id));
  const core = new Set(recipe.core ?? []);
  const required = [...new Set(recipe.required)];
  const owned: string[] = [];
  const assumed: string[] = [];
  const swaps: AppliedSwap[] = [];
  const missing: string[] = [];
  const suggestions: Substitution[] = [];

  for (const id of required) {
    if (!state.haveNot.has(id) && state.have.has(id)) {
      owned.push(id);
      continue;
    }
    if (!state.haveNot.has(id) && staples.has(id)) {
      assumed.push(id);
      continue;
    }
    const available = substitutions.filter(
      (swap) =>
        swap.from === id &&
        swap.to.length > 0 &&
        swap.to.every(
          (replacement) =>
            !state.haveNot.has(replacement) &&
            (state.have.has(replacement) || staples.has(replacement)),
        ),
    );
    suggestions.push(...available);
    const eligible = core.has(id)
      ? undefined
      : available.find((swap) => ELIGIBLE_QUALITIES.has(swap.quality ?? 'good'));
    if (eligible) {
      swaps.push({
        missingId: id,
        substituteIds: [...eligible.to],
        ratio: eligible.ratio,
        quality: (eligible.quality ?? 'good') as AppliedSwap['quality'],
        note: eligible.note,
      });
    } else {
      missing.push(id);
    }
  }
  return {
    tier: missing.length ? 'missing' : swaps.length ? 'swaps' : 'ready',
    requiredCount: required.length,
    coveredCount: required.length - missing.length,
    owned,
    staples: assumed,
    swaps,
    missing,
    suggestions,
  };
}

export function visibleByDefault(result: RecipeEligibility): boolean {
  return result.tier !== 'missing';
}
