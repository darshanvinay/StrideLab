# Recipe catalog

The checked-in files are currently the 25-recipe development sample. Replace
them with the deployable 10,000-recipe catalog by following
[`scripts/README.md`](../scripts/README.md)'s "Deployable food-recipes catalog"
section. The generated `recipe-meta.json` is keyed by recipe ID and includes
the source image URL, cuisine/category, description, and preparation steps for
the in-page recipe details dialog.

## Initial simulation dataset

`recipes.json` and `ingredients.json` were generated using `scripts/clean_recipes.py`
from the 25-recipe public development sample returned by
https://www.themealdb.com/api/json/v1/1/search.php?s= on 2026-10-12.
API documentation: https://www.themealdb.com/api.php.
This is a small API sample, not the full TheMealDB dataset or a representative benchmark.

Cleaning kept all 25 recipes and 114 ingredients, with the default 400-ingredient cap.
The raw response contained no cooking-time field, so minutes are heuristic estimates.
`substitutions.json` is a small manually authored, editable set of cooking suggestions;
notes describe where each replacement is applicable. `to` denotes all ingredients
needed together for a replacement, not a list of alternatives.

`sim-results.json` contains the seed, dataset hashes, assumptions, summaries, and
paired per-target results. Replace the recipe dataset using the cleaner and rerun
the simulator before drawing conclusions about a larger catalog.
