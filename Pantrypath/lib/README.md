# PantryPath core

`types.ts` defines the app's ingredient, recipe, substitution, and state shapes.
`recipes.ts` exports pure `getViable`, `score`, `nextQuestion`, and `oneAway` functions.
Default exports use the bundled ingredient and substitution JSON catalogs.
`createRecipeEngine(ingredients, substitutions)` binds a different catalog without
changing module globals; useful for tests and alternate datasets.

- `getViable(recipes, state)` returns recipes with no required ingredient in `haveNot`.
  Keep `have` and `haveNot` disjoint; never place assumed staples in `haveNot`.
- `score(recipe, state)` returns completeness + moodFit, with each coefficient
  configurable at the top of the module. Completeness uses unique required IDs
  and assumes staples owned. Empty requirements mean completeness 1. MoodFit is
  the negative absolute-distance sum for chosen heaviness, spice, and effort.
  Time is deliberately not included in this requested formula.
- `nextQuestion(viable, weights, state)` returns an ingredient ID or `null`.
  `weights` is an object keyed by recipe ID; missing weights default to 1.
  Weights must be finite and nonnegative. Entropy ties favor higher required
  weight share, then alphabetical ingredient ID. Staples, previously asked or
  already known ingredients, and shares of 0 or 1 are skipped.
- `oneAway(recipes, state)` returns `{ recipe, missing, substitutions }` entries.
  Missing means neither owned nor a staple, including confirmed absences.
  Optional ingredients do not count. Suggestions require every ingredient in
  their `to` bundle to be available. A recipe remains in the output even if no
  substitution is available. Suggestions include their original applicability notes.

## Tests and simulation

```sh
npm install
npm test
npm run typecheck
npm run simulate -- --n 100 --seed 42
```

The simulator defaults to bundled data and writes `data/sim-results.json`.
Alternate input/output paths are available with `--recipes`, `--ingredients`,
and `--output`. Functions in `simulation.ts` implement the pure simulation logic;
`scripts/simulate.ts` handles filesystem access and console output only.

Targets are sampled with replacement and paired across strategies. The unknown
pantry begins empty; the simulated user owns the target's required and optional
ingredients plus staples. Answers update both asked and have/haveNot. Ranking
uses score descending and recipe ID ascending for ties. A target already in the
top five costs zero questions. Both strategies use neutral mood; adaptive
question weights are uniform to isolate question selection. The random baseline
uses a seeded shuffled order, skipping ingredients no longer required by any
viable recipe. It may ask an ingredient shared by all remaining recipes, while
the adaptive strategy follows its specified p=1 exclusion.

If questions run out before a target reaches the top five, that trial is marked
unresolved. Mean, median, and nearest-rank p90 include only successful trials;
always compare those alongside success counts. Identical ingredient profiles can
make some targets impossible to distinguish under deterministic ranking ties.
