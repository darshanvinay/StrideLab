# Recipe data cleaner

Requires Python 3.10+; no packages or API access needed.

From the project root, run:

```sh
python3 scripts/clean_recipes.py /path/to/raw-recipes.json
python3 scripts/clean_recipes.py /path/to/recipes.csv
```

Outputs default to `data/recipes.json` and `data/ingredients.json`, relative to the
project, regardless of the working directory. Running again replaces these files.
No raw dataset is included. To inspect a trial run separately:

```sh
python3 scripts/clean_recipes.py /path/to/raw-recipes.json --output-dir /tmp/pantrypath-preview --top-ingredients 400 --seed 42
```

The report includes counts of input, malformed, filtered, and kept recipes;
ingredient counts; and 10 randomly selected cleaned recipes (or all if fewer
than 10 survive). The fixed seed makes sanity checks reproducible.

Supported input:

- TheMealDB `{ "meals": [...] }`, including numbered `strIngredientN` and
  `strMeasureN`, `strMeal`, `strInstructions`, and `strTags`.
- JSON arrays or `{ "recipes": [...] }` with `title` and `ingredients`.
- CSV with `title` and `ingredients`; ingredients can be a JSON list, a Python
  list literal (RecipeNLG), or newline/semicolon separated text. `directions`
  and `instructions` accept the same formats. Commas never delimit ingredients.

Generic example:

```json
[
  {
    "title": "Garlic eggs",
    "ingredients": ["2 eggs", "2 cloves garlic, minced", "salt to taste"],
    "directions": ["Beat eggs.", "Cook with garlic."],
    "minutes": 10,
    "tags": ["breakfast"]
  }
]
```

Edit `synonyms.json` to map names to canonical names; use `--synonyms PATH` for
another map. Names become stable snake-case IDs. Keep distinct ingredients separate
when they are not interchangeable: ground coriander stays distinct from cilantro.
Loader changes belong in `load_rows()` and field adaptation in `adapt_row()`.
All scoring, vocabulary, optional-marker, unit, prep, staple, and category
heuristics are named constants at the top of `clean_recipes.py`.

Heuristic assumptions:

- English ingredient strings; parenthetical details and comma prep suffixes are
  removed. Alternatives use their first choice. This is a rule-based cleaner,
  so unusual compound lines should be reviewed in the sample output.
- Optional markers override title/position rules. Duplicate occurrences merge,
  with required taking precedence if any occurrence is required.
- Frequency counts each ingredient once per recipe, after synonym merging.
  Equal frequencies break alphabetically. Required ingredients outside the top
  vocabulary drop a recipe; excluded optional ingredients disappear. Unused
  ingredients are omitted from the final inventory, so it may contain fewer
  than 400 entries. Staples follow the same cap and remain in recipe references;
  the app can treat `isStaple` ingredients as always owned.
- Spice and heaviness include retained optional ingredients. Each weighted term
  contributes once per recipe. Effort combines unique required ingredients and
  available step count. Scores are thresholded to integers 0–3.
- Minutes use `minutes`, `total_time`, `totalTime`, `cook_time`, or `cookTime`
  in that priority order. Numeric minutes, ISO durations such as `PT1H15M`,
  and text such as `1 hour 15 minutes` are supported. Missing time estimates
  use 10 + 5 minutes per step, or 30 minutes without steps. Estimates are not
  validated cooking times. Prose instructions approximate steps by sentences.
- Malformed recipes are counted and skipped rather than retaining partial
  ingredient lists. Empty or all-optional recipes are skipped.
- Recipe IDs are unique sequential IDs; they can change if the dataset changes.

Run the Python pipeline tests (the future app's TypeScript logic can use Vitest):

```sh
python3 -m unittest discover -s scripts/tests -v
```

## Deployable food-recipes catalog

PantryPath now uses [untitledwebsite123/food-recipes](https://huggingface.co/datasets/untitledwebsite123/food-recipes),
which has 522,517 Food.com recipes. The source contains title, ingredient
parts and quantities, total time, instructions, category/keyword tags, and
recipe image URLs.

Download `recipes.csv` once during development or CI, then build the catalog:

```sh
curl -L -o /tmp/food-recipes.csv 'https://huggingface.co/datasets/untitledwebsite123/food-recipes/resolve/main/recipes.csv?download=true'
npm run build:catalog -- /tmp/food-recipes.csv
npm run build
```

`build_food_recipes.py` streams the 700 MB CSV, selects a deterministic
200,000-record image-backed candidate pool, runs the existing ingredient
cleaner, reserves space for every recognized cuisine, and writes a 10,000-recipe static catalog to `data/`. These committed
or CI-generated JSON files are what Next.js bundles at deploy time; the live
site never downloads the dataset or contacts Hugging Face.

Before a PostgreSQL catalog import, apply all files in `supabase/migrations/`
in filename order. The importer canonicalizes legacy kebab-case ingredient IDs,
merges aliases, replaces the catalog snapshot in one transaction, and rebuilds
`ingredient_stats`:

```sh
npm run report:ingredients
npm run import:recipes -- --dry-run
DATABASE_URL='postgresql://…' npm run import:recipes
```

`data/ingredient-alias-report.json` records merged source aliases, deterministic
fallback IDs for ingredients outside the curated question catalog, and likely
near-duplicates that still need review. Re-run the report after editing
`scripts/synonyms.json` or `lib/ingredients.ts`.

The builder requires usable images and instruction steps. It maps recognized
keyword tags (such as Indian, Italian, Chinese, Thai, and Mexican) to cuisine
chips and labels other records `International`. Its source constants at the top
of `build_food_recipes.py` are the place to adjust catalog size, candidate
pool size, vocabulary cap, and cuisine mappings.
